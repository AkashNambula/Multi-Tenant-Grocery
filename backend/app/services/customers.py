import re
import secrets

from sqlalchemy import or_, select

from .. import models as m
from ..auth import hash_password, matches, revoke_user
from ..config import settings
from ..repositories import fail, tenant_rows, uid
from .catalog import find_pack
from .orders import get_order
from .uploads import publish


def guest_id(request, response=None):
    value = request.cookies.get("ov_guest", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", value):
        if response is None:
            return None
        value = secrets.token_urlsafe(32)
        response.set_cookie("ov_guest", value, max_age=60 * 60 * 24 * 30, path="/api",
                            httponly=True, secure=settings.app_cookie_secure, samesite="lax")
    return value


def ensure_contact(db, store, email, mobile, except_id=""):
    duplicate = db.scalar(select(m.StoreUser.id).where(
        m.StoreUser.tenant_id == store.id, m.StoreUser.id != except_id,
        or_(m.StoreUser.mobile == mobile, m.StoreUser.email == email if email else False)))
    if duplicate:
        fail("An account with those details already exists at this store.", 409)


def create_customer(db, store, values, *, id=None, locked=False):
    ensure_contact(db, store, values.email, values.mobile)
    user = m.User(id=id or uid(), role="customer", name=values.name, email=values.email, mobile=values.mobile,
                  password_hash=None if locked else hash_password(values.password))
    db.add(user)
    db.flush()
    db.add(m.StoreUser(tenant_id=store.id, id=user.id, role="customer", email=user.email or None, mobile=user.mobile))
    db.flush()
    return user


def save_profile(db, store, actor, values):
    user = actor.user
    ensure_contact(db, store, values.email, values.mobile, user.id)
    member = db.get(m.StoreUser, (store.id, user.id))
    user.name, user.email, user.mobile = values.name, values.email, values.mobile
    member.email, member.mobile = values.email or None, values.mobile
    originals = {row.id: row for row in tenant_rows(db, m.CustomerAddress, store, m.CustomerAddress.customer_id == user.id)}
    for address in values.addresses:
        row = originals.pop(address.id, None)
        data = address.model_dump(exclude={"id"})
        if row:
            row.details = data
        else:
            db.add(m.CustomerAddress(tenant_id=store.id, customer_id=user.id, id=address.id, details=data))
    for row in originals.values():
        db.delete(row)


def change_password(db, actor, values):
    db.refresh(actor.user, with_for_update=True)
    if not matches(values.current, actor.user.password_hash):
        fail("Current password is incorrect.")
    actor.user.password_hash = hash_password(values.next)
    revoke_user(db, actor.id)


def merge_wishlist(db, store, user, guest):
    if guest:
        for row in tenant_rows(db, m.GuestWishlist, store, m.GuestWishlist.guest_id == guest):
            if not db.get(m.Wishlist, (store.id, user.id, row.product_id)):
                db.add(m.Wishlist(tenant_id=store.id, customer_id=user.id, product_id=row.product_id))
            db.delete(row)


def set_wishlist(db, store, identity, guest, product_id, saved):
    product = db.get(m.Product, (store.id, product_id))
    category = db.get(m.Category, (store.id, product.category_id)) if product else None
    if saved and (not product or not category or product.archived or not product.active or category.archived or not category.active):
        fail("Product unavailable.", 404)
    model = m.Wishlist if identity else m.GuestWishlist
    owner = identity.id if identity else guest
    row = db.get(model, (store.id, owner, product_id))
    if saved and not row:
        column = "customer_id" if identity else "guest_id"
        db.add(model(tenant_id=store.id, product_id=product_id, **{column: owner}))
    elif not saved and row:
        db.delete(row)


def save_review(db, store, actor, product_id, values):
    order = get_order(db, store, values.orderId, actor.id)
    matching = db.scalar(select(m.OrderItem.order_id).where(m.OrderItem.tenant_id == store.id,
                         m.OrderItem.order_id == order.id, m.OrderItem.product_id == product_id).limit(1))
    if order.status != "Delivered" or not matching:
        fail("You can only review products from your delivered orders.", 403)
    review = db.scalar(select(m.Review).where(m.Review.tenant_id == store.id, m.Review.product_id == product_id,
                                             m.Review.customer_id == actor.id))
    if not review:
        review = m.Review(id=uid(), tenant_id=store.id, product_id=product_id, customer_id=actor.id)
        db.add(review)
    review.order_id = order.id
    review.rating = values.rating
    review.details = {"authorName": actor.user.name, "text": values.text,
                      "images": [publish(db, store, actor, image, "review") for image in values.images]}

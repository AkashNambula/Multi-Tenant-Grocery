from fastapi import APIRouter, BackgroundTasks, Query, Request, Response
from sqlalchemy import func, or_, select

from .. import models as m, schemas as s
from ..dependencies import Db, authorized_customer, optional_customer
from ..repositories import audit, fail, resolve_store
from ..services import customers, orders, views

router = APIRouter(tags=["Storefront"])


@router.get("/directory")
def directory(db: Db):
    result = views.empty(db)
    result["tenants"] = views.directory(db)
    return result


@router.get("/stores/{slug}")
def storefront(slug: str, request: Request, response: Response, db: Db):
    store = resolve_store(db, slug)
    actor = optional_customer(request, db, store)
    return views.storefront(db, request, response, store, actor)


@router.get("/stores/{slug}/identity")
def public_store(slug: str, db: Db):
    return views.store_view(db, resolve_store(db, slug))


@router.get("/stores/{slug}/products")
def catalog(slug: str, db: Db, q: str = Query("", max_length=200), category: s.Id | None = None,
            page: int = Query(1, ge=1, le=100000), size: int = Query(20, ge=1, le=100)):
    store = resolve_store(db, slug)
    filters = [m.Product.tenant_id == store.id, m.Product.active.is_(True), m.Product.archived.is_(False),
               m.Category.active.is_(True), m.Category.archived.is_(False)]
    if category:
        filters.append(m.Product.category_id == category)
    if q:
        filters.append(or_(m.Product.name.contains(q, autoescape=True), m.Product.brand.contains(q, autoescape=True),
                           m.Product.details["nameTe"].as_string().contains(q, autoescape=True)))
    query = select(m.Product.id).join(m.Category, (m.Category.tenant_id == m.Product.tenant_id)
                                    & (m.Category.id == m.Product.category_id)).where(*filters)
    count = db.scalar(select(func.count()).select_from(query.subquery()))
    ids = list(db.scalars(query.order_by(m.Product.created_at.desc(), m.Product.id).offset((page-1)*size).limit(size)))
    return {"items": views.catalog(db, store, selected=ids)[1], "count": count, "page": page}


@router.get("/stores/{slug}/products/{product_id}")
def product(slug: str, product_id: s.Id, db: Db):
    store = resolve_store(db, slug)
    products = views.catalog(db, store, selected=[product_id])[1]
    if not products:
        fail("Product unavailable.", 404)
    return products[0]


@router.get("/stores/{slug}/delivery")
def delivery(slug: str, db: Db, area: s.Text, city: s.Text, pin: s.Pin):
    store = resolve_store(db, slug)
    zone = orders.find_zone(db, store, s.Location(area=area, city=city, pin=pin))
    return ({"eligible": True, "delivery": zone.delivery, "minimum": zone.minimum}
            if zone else {"eligible": False})


@router.put("/stores/{slug}/profile", status_code=204)
def profile(slug: str, request: Request, values: s.Profile, db: Db):
    store, actor = authorized_customer(request, db, slug)
    customers.save_profile(db, store, actor, values)
    audit(db, actor, "customer_profile", actor.id, store)


@router.get("/stores/{slug}/cart")
def read_cart(slug: str, request: Request, db: Db):
    store, actor = authorized_customer(request, db, slug, write=False)
    return {"items": [orders.line_json(row) for row in orders.cart_rows(db, store, actor.id)]}


@router.post("/stores/{slug}/cart/items", status_code=204)
def add_cart(slug: str, request: Request, values: s.CartAdd, db: Db):
    store, actor = authorized_customer(request, db, slug)
    orders.add_line(db, store, actor.id, values.line, values.actionId)


@router.patch("/stores/{slug}/cart/items", status_code=204)
def edit_cart(slug: str, request: Request, values: s.CartEdit, db: Db):
    store, actor = authorized_customer(request, db, slug)
    orders.edit_cart(db, store, actor.id, values)


@router.post("/stores/{slug}/checkout/quote")
def quote(slug: str, request: Request, values: s.CheckoutQuote, db: Db):
    store, actor = authorized_customer(request, db, slug, write=False)
    return orders.quote(db, store, actor.id, values.location, values.couponCode)[0]


@router.post("/stores/{slug}/checkout", status_code=201)
def checkout(slug: str, request: Request, values: s.Checkout, tasks: BackgroundTasks, db: Db):
    store, actor = authorized_customer(request, db, slug)
    order_id = orders.place_order(db, store, actor, values, tasks)
    audit(db, actor, "checkout", order_id, store)
    db.flush()
    return {"id": order_id, "order": views.order_views(db, store, customer_id=actor.id, only=[order_id])[0]}


@router.get("/stores/{slug}/orders")
def my_orders(slug: str, request: Request, db: Db):
    store, actor = authorized_customer(request, db, slug, write=False)
    return views.order_views(db, store, customer_id=actor.id)


@router.get("/stores/{slug}/orders/{order_id}")
def my_order(slug: str, order_id: s.Id, request: Request, db: Db):
    store, actor = authorized_customer(request, db, slug, write=False)
    orders.get_order(db, store, order_id, actor.id)
    return views.order_views(db, store, customer_id=actor.id, only=[order_id])[0]


@router.post("/stores/{slug}/orders/{order_id}/cancel", status_code=204)
def cancel(slug: str, order_id: s.Id, request: Request, tasks: BackgroundTasks, db: Db):
    store, actor = authorized_customer(request, db, slug)
    orders.transition(db, store, actor, order_id, "Cancelled", tasks, customer=True)
    audit(db, actor, "customer_cancel", order_id, store)


@router.post("/stores/{slug}/orders/{order_id}/reorder")
def reorder(slug: str, order_id: s.Id, request: Request, db: Db):
    store, actor = authorized_customer(request, db, slug)
    return orders.reorder(db, store, actor.id, order_id)


@router.put("/stores/{slug}/wishlist/{product_id}", status_code=204)
def wishlist(slug: str, product_id: s.Id, request: Request, response: Response, values: s.WishlistWrite, db: Db):
    store = resolve_store(db, slug, locked=True)
    actor = optional_customer(request, db, store)
    customers.set_wishlist(db, store, actor, customers.guest_id(request, response) if not actor else None, product_id, values.saved)


@router.put("/stores/{slug}/reviews/{product_id}", status_code=204)
def review(slug: str, product_id: s.Id, request: Request, values: s.ReviewWrite, db: Db):
    store, actor = authorized_customer(request, db, slug)
    customers.save_review(db, store, actor, product_id, values)
    audit(db, actor, "product_review", product_id, store)

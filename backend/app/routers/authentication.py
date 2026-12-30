from fastapi import APIRouter, Request, Response
from sqlalchemy import or_, select

from .. import auth, models as m, schemas as s
from ..dependencies import Db
from ..repositories import audit, fail, resolve_store
from ..services import customers

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/login")
def login(request: Request, response: Response, values: s.Login, db: Db):
    if values.role == "shop-admin" and not values.slug:
        fail("Choose the store for this Shop Admin account.")
    store = resolve_store(db, values.slug, locked=True) if values.slug else None
    auth.require_browser_scope(request, values.role, store)
    if values.role == "customer":
        identifier = values.identifier.lower()
        user = db.scalar(select(m.User).join(m.StoreUser, m.User.id == m.StoreUser.id).where(
            m.StoreUser.tenant_id == store.id, m.StoreUser.role == "customer", m.StoreUser.active.is_(True),
            or_(m.StoreUser.email == identifier, m.StoreUser.mobile == identifier)))
    else:
        query = select(m.User).where(m.User.role == values.role, m.User.username == values.identifier.lower())
        if store:
            query = query.join(m.StoreUser, m.StoreUser.id == m.User.id).where(
                m.StoreUser.tenant_id == store.id, m.StoreUser.role == values.role, m.StoreUser.active.is_(True))
        user = db.scalar(query)
    if not auth.matches(values.password, user.password_hash if user else None):
        fail("Email, username, mobile number or password is incorrect, or access is disabled.", 401)
    if values.role == "customer":
        customers.merge_wishlist(db, store, user, customers.guest_id(request))
    audit(db, user, "login", user.id, store)
    return auth.start(db, request, response, user, store, values.remember)


@router.post("/{slug}/register", status_code=201)
def register(slug: str, request: Request, response: Response, values: s.Registration, db: Db):
    store = resolve_store(db, slug, locked=True)
    auth.require_browser_scope(request, "customer", store)
    user = customers.create_customer(db, store, values)
    customers.merge_wishlist(db, store, user, customers.guest_id(request))
    audit(db, user, "register", user.id, store)
    return auth.start(db, request, response, user, store)


@router.post("/refresh")
def refresh(request: Request, response: Response, values: s.Scope, db: Db, restore: bool = False):
    from ..repositories import ALIASES
    slug = ALIASES.get(values.slug, values.slug)
    if restore and not request.cookies.get(auth.cookie_name(values.role, slug)):
        return Response(status_code=204)
    return auth.refresh(db, request, response, values)


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, values: s.Scope, db: Db):
    auth.logout(db, request, response, values)


@router.get("/session")
def session(request: Request, db: Db):
    actor = auth.identity(request, db)
    slug = db.get(m.Store, actor.session.tenant_id).slug if actor.session.tenant_id else None
    return {"id": actor.id, "role": actor.user.role, "tenantId": actor.session.tenant_id, "slug": slug}


@router.get("/profile")
def profile(request: Request, db: Db):
    user = auth.identity(request, db).user
    return {"name": user.name, "email": user.email, "mobile": user.mobile}


@router.patch("/profile", status_code=204)
def edit_profile(request: Request, values: s.PlatformProfile, db: Db):
    actor = auth.identity(request, db)
    if actor.user.role == "customer":
        fail("Use your storefront profile to update your details.", 403)
    db.refresh(actor.user, with_for_update=True)
    actor.user.name, actor.user.email = values.name, values.email
    audit(db, actor, "admin_profile", actor.id)


@router.post("/password")
def password(request: Request, response: Response, values: s.PasswordChange, db: Db):
    actor = auth.identity(request, db)
    store = None
    if actor.session.tenant_id:
        store = db.get(m.Store, actor.session.tenant_id, with_for_update=True)
        actor = auth.identity(request, db)
    customers.change_password(db, actor, values)
    audit(db, actor, "change_password", actor.id, store)
    return auth.start(db, request, response, actor.user, store, actor.session.remember)

from fastapi import APIRouter, BackgroundTasks, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import or_, select

from .. import auth, models as m, schemas as s
from ..dependencies import Db
from ..repositories import audit, fail, resolve_store
from ..services import customers, otp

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
        user = db.scalar(query.with_for_update())
    if not auth.matches(values.password, user.password_hash if user else None):
        fail("Email, username, mobile number or password is incorrect, or access is disabled.", 401)
    if values.role == "customer":
        customers.merge_wishlist(db, store, user, customers.guest_id(request))
    audit(db, user, "login", user.id, store)
    return auth.start(db, request, response, user, store, values.remember)


def request_code(db, tasks, request, target, store):
    status, message, retry_after = otp.request_code(db, tasks, request, target, store.name if store else "Super Admin")
    body = {"message" if status == 202 else "detail": message}
    if retry_after is not None:
        body["retryAfter"] = retry_after
    headers = {"Retry-After": str(retry_after)} if status == 429 and retry_after is not None else None
    return JSONResponse(body, status_code=status, headers=headers, background=tasks)


def otp_store(request, db, values, *, locked=False):
    if values.role == "shop-admin" and not values.slug:
        fail("Choose the store for this Shop Admin account.")
    store = resolve_store(db, values.slug, locked=locked) if values.slug else None
    auth.require_browser_scope(request, values.role, store)
    return store


@router.post("/otp/request", status_code=202)
def request_otp(request: Request, tasks: BackgroundTasks, values: s.OtpRequest, db: Db):
    store = otp_store(request, db, values)
    target = otp.Target(values.role, store.id if store else None, values.email, values.purpose)
    return request_code(db, tasks, request, target, store)


@router.post("/otp/verify")
def verify_otp(request: Request, values: s.OtpVerify, db: Db):
    store = otp_store(request, db, values, locked=True)
    target = otp.Target(values.role, store.id if store else None, values.email, values.purpose)
    if not otp.client_allowed(db, request, "verify", 60):
        return JSONResponse({"detail": "Too many attempts. Try again later."}, status_code=429)
    row = otp.consume_code(db, target, values.code)
    user = otp.eligible_account(db, target, locked=True) if row else None
    if not user or user.id != row.user_id:
        return JSONResponse({"detail": otp.INVALID_CODE}, status_code=400)
    return {"token": otp.create_reset_token(row)}


@router.post("/password/reset", status_code=204)
def reset_password(request: Request, response: Response, values: s.PasswordReset, db: Db):
    store = otp_store(request, db, values, locked=True)
    target = otp.Target(values.role, store.id if store else None, values.email, "password-reset")
    if not otp.client_allowed(db, request, "reset", 30):
        return JSONResponse({"detail": "Too many attempts. Try again later."}, status_code=429)
    row = otp.consume_reset_token(db, target, values.token)
    user = otp.eligible_account(db, target, locked=True) if row else None
    if not user or user.id != row.user_id:
        return JSONResponse({"detail": "Password reset expired or was already used. Request a new code."}, status_code=400)
    user.password_hash = auth.hash_password(values.password)
    auth.revoke_user(db, user.id)
    audit(db, user, "reset_password", user.id, store)
    cookie = auth.cookie_name(values.role, store.slug if store else None)
    raw = request.cookies.get(cookie)
    refresh_token = db.get(m.RefreshToken, auth.digest(raw)) if raw else None
    session = db.get(m.AuthSession, refresh_token.session_id) if refresh_token else None
    if session and session.user_id == user.id:
        auth.delete_cookie(response, cookie)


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
    if actor.user.role == "shop-admin" and actor.user.email != values.email:
        if not values.email:
            fail("Enter an email address for this Shop Admin account.")
        auth.revoke_user(db, actor.id)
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

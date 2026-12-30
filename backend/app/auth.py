from dataclasses import dataclass
from datetime import timedelta
import hashlib
import secrets
from urllib.parse import urlsplit

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError, VerificationError
from fastapi import Request, Response
from sqlalchemy import select, update

from . import models as m
from .config import settings
from .database import utcnow
from .repositories import ALIASES, fail, membership, resolve_store, uid

hasher = PasswordHasher()
dummy_hash = hasher.hash(secrets.token_urlsafe(32))
ISSUER = "onevisit-grocery"
AUDIENCE = "onevisit-grocery-api"
ACCESS_TIME = timedelta(minutes=10)
COOKIE_PATH = "/api/auth"


@dataclass
class Identity:
    user: m.User
    session: m.AuthSession

    @property
    def id(self):
        return self.user.id


def hash_password(value):
    return hasher.hash(value)


def matches(password, encoded):
    try:
        return hasher.verify(encoded or dummy_hash, password) and bool(encoded)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def cookie_name(role, slug):
    return "ov_refresh_" + (slug if role == "customer" else role.replace("-", "_"))


def set_cookie(response: Response, name, value, session):
    seconds = max(0, int((session.expires_at - utcnow()).total_seconds()))
    response.set_cookie(name, value, max_age=seconds if session.remember else None, path=COOKIE_PATH,
                        httponly=True, secure=settings.app_cookie_secure, samesite="lax")


def delete_cookie(response: Response, name):
    response.delete_cookie(name, path=COOKIE_PATH, httponly=True, secure=settings.app_cookie_secure, samesite="lax")


def session_payload(user, session):
    now = utcnow()
    access = jwt.encode({"sub": user.id, "sid": session.id, "iat": now, "exp": now + ACCESS_TIME,
                         "iss": ISSUER, "aud": AUDIENCE}, settings.jwt_secret, algorithm="HS256")
    return {"accessToken": access, "session": {"role": user.role, "id": user.id, "tenantId": session.tenant_id,
                                             "remember": session.remember}}


def rotate(db, response, user, session, slug):
    refresh = secrets.token_urlsafe(48)
    db.add(m.RefreshToken(digest=digest(refresh), session_id=session.id))
    set_cookie(response, cookie_name(user.role, slug), refresh, session)
    return {**session_payload(user, session), "slug": slug}


def require_browser_scope(request, role, store):
    origin = request.headers.get("origin")
    if not origin:
        return
    host = urlsplit(origin).hostname or ""
    domain = settings.app_base_domain
    if host == domain or host.endswith("." + domain):
        prefix = host.removesuffix("." + domain)
        allowed = host == "admin." + domain if role == "super-admin" else bool(store and ALIASES.get(prefix, prefix) == store.slug)
        if not allowed:
            fail("Open the sign-in page for this store.", 403)


def start(db, request, response, user, store, remember=False):
    require_browser_scope(request, user.role, store)
    # Revoke the prior browser session for this portal when switching accounts.
    slug = store.slug if store else None
    existing_token = request.cookies.get(cookie_name(user.role, slug))
    if existing_token:
        token = db.get(m.RefreshToken, digest(existing_token))
        if token:
            previous = db.get(m.AuthSession, token.session_id, with_for_update=True)
            if previous:
                previous.revoked_at = utcnow()
    session = m.AuthSession(id=uid(), user_id=user.id, tenant_id=store.id if store else None,
                            expires_at=utcnow() + timedelta(days=30 if remember else 1), remember=remember)
    db.add(session)
    db.flush()
    return rotate(db, response, user, session, slug)


def verify_session(db, session, store=None):
    if not session or session.revoked_at or session.expires_at <= utcnow():
        return
    user = db.get(m.User, session.user_id)
    if not user:
        return
    if user.role != "super-admin":
        store = store or db.get(m.Store, session.tenant_id)
        if (not store or session.tenant_id != store.id or not store.active or
                not membership(db, store, user.id, user.role)):
            return
    elif session.tenant_id is not None:
        return
    return user


def identity(request: Request, db, *, optional=False):
    authorization = request.headers.get("Authorization")
    if not authorization and optional:
        return
    try:
        scheme, token = (authorization or "").split(" ", 1)
        if scheme.lower() != "bearer":
            raise ValueError()
        claims = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"], issuer=ISSUER, audience=AUDIENCE,
                            options={"require": ["exp", "iat", "sub", "sid"]})
    except (ValueError, jwt.InvalidTokenError):
        fail("Sign in to continue.", 401)
    session = db.get(m.AuthSession, claims["sid"])
    user = verify_session(db, session)
    if not user or user.id != claims["sub"]:
        fail("Your session expired. Sign in again.", 401)
    return Identity(user, session)


def require(request, db, role, store=None, module=None):
    actor = identity(request, db)
    if actor.user.role != role or (store and actor.session.tenant_id != store.id):
        fail("This account does not have access.", 403)
    member = membership(db, store, actor.id, role) if store else None
    if store and (not member or (module and module not in member.modules)):
        fail("This account does not have access.", 403)
    return actor


def revoke_user(db, user_id):
    db.execute(update(m.AuthSession).where(m.AuthSession.user_id == user_id, m.AuthSession.revoked_at.is_(None))
               .values(revoked_at=utcnow()))


def refresh(db, request, response, scope):
    store = resolve_store(db, scope.slug) if scope.slug else None
    name = cookie_name(scope.role, store.slug if store else None)
    raw = request.cookies.get(name)
    token = db.scalar(select(m.RefreshToken).where(m.RefreshToken.digest == digest(raw)).with_for_update()) if raw else None
    session = db.get(m.AuthSession, token.session_id, with_for_update=True) if token else None
    if scope.role == "shop-admin" and not store and session and session.tenant_id:
        store = db.get(m.Store, session.tenant_id)
    user = verify_session(db, session, store)
    if not user or user.role != scope.role or session.tenant_id != (store.id if store else None):
        fail("Sign in to continue.", 401)
    require_browser_scope(request, user.role, store)
    if token.used_at:
        session.revoked_at = utcnow()
        delete_cookie(response, name)
        # Commit reuse revocation before returning the failure.
        db.flush()
        response.status_code = 401
        return {"detail": "Your session expired. Sign in again."}
    token.used_at = utcnow()
    return rotate(db, response, user, session, store.slug if store else None)


def logout(db, request, response, scope):
    store = resolve_store(db, scope.slug, allow_inactive=True) if scope.slug else None
    name = cookie_name(scope.role, store.slug if store else None)
    raw = request.cookies.get(name)
    token = db.get(m.RefreshToken, digest(raw)) if raw else None
    if token:
        session = db.get(m.AuthSession, token.session_id, with_for_update=True)
        if scope.role == "shop-admin" and not store and session and session.tenant_id:
            store = db.get(m.Store, session.tenant_id)
        user = db.get(m.User, session.user_id) if session else None
        if user and user.role == scope.role and session.tenant_id == (store.id if store else None):
            require_browser_scope(request, user.role, store)
            session.revoked_at = utcnow()
    delete_cookie(response, name)

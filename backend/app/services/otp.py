from dataclasses import dataclass
from datetime import timedelta
import hmac
import json
from math import ceil
import secrets

from sqlalchemy import select
from sqlalchemy.dialects.mysql import insert as mysql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from .. import database, models as m
from ..config import settings
from ..database import utcnow
from . import email

CODE_LIFETIME = timedelta(minutes=5)
COOLDOWN = timedelta(seconds=60)
RATE_WINDOW = timedelta(minutes=15)
MAX_ATTEMPTS = 5
INVALID_CODE = "The code is invalid, expired or unavailable. Request a new code if needed."


def fingerprint(*values):
    payload = json.dumps(values, separators=(",", ":")).encode()
    return hmac.digest(settings.jwt_secret.encode(), payload, "sha256").hex()


@dataclass(frozen=True)
class Target:
    role: str
    tenant_id: str | None
    address: str
    purpose: str

    @property
    def key(self):
        return fingerprint("email-challenge", self.role, self.tenant_id, self.address, self.purpose)


def lock_row(db, model, key, **initial):
    # Insert the slot if it is absent and lock the same row across workers.
    if db.get_bind().dialect.name == "mysql":
        query = mysql_insert(model).values(key=key, **initial).on_duplicate_key_update(key=model.key)
    else:
        query = sqlite_insert(model).values(key=key, **initial).on_conflict_do_nothing(index_elements=["key"])
    db.execute(query)
    return db.get(model, key, with_for_update=True)


def allowed(db, key, maximum):
    now = utcnow()
    row = lock_row(db, m.EmailRateLimit, key, expires_at=now + RATE_WINDOW, count=0)
    if row.expires_at <= now:
        row.expires_at, row.count = now + RATE_WINDOW, 0
    if row.count >= maximum:
        return False
    row.count += 1
    return True


def client_allowed(db, request, action, maximum):
    host = request.client.host if request.client else "unknown"
    return allowed(db, fingerprint("email-rate-ip", action, host), maximum)


def request_code(db, tasks, request, target, store_name):
    if not email.configured():
        return 503, "Email delivery is unavailable. Try again later.", None
    if not client_allowed(db, request, "send", 30):
        return 429, "Too many code requests. Try again later.", None
    now = utcnow()
    row = lock_row(db, m.EmailChallenge, target.key, nonce="", code_digest="", requested_at=now,
                   expires_at=now, attempts=0, delivered=False, used=False)
    remaining = ceil((row.requested_at + COOLDOWN - now).total_seconds())
    if row.nonce and remaining > 0:
        return 429, f"Wait {remaining} seconds before requesting another code.", remaining
    if not allowed(db, fingerprint("email-rate-target", target.role, target.tenant_id, target.address), 5):
        # Discard a newly reserved slot when the address has already reached its send limit.
        if not row.nonce:
            db.delete(row)
        return 429, "Too many code requests. Try again later.", None
    nonce = secrets.token_hex(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    row.nonce = nonce
    row.code_digest = fingerprint("email-code", target.key, nonce, code)
    row.requested_at, row.expires_at = now, now + CODE_LIFETIME
    row.user_id, row.reset_digest = None, None
    row.attempts, row.delivered, row.used = 0, False, False
    tasks.add_task(deliver_code, target, nonce, code, store_name)
    return 202, "If this email is registered, check your inbox and spam folder for a code.", int(COOLDOWN.total_seconds())


def eligible_account(db, target, *, locked=False):
    query = select(m.User).where(m.User.role == target.role, m.User.email == target.address,
                                 m.User.password_hash.is_not(None))
    if target.tenant_id:
        query = query.join(m.StoreUser, m.StoreUser.id == m.User.id).join(m.Store, m.Store.id == m.StoreUser.tenant_id)
        query = query.where(m.StoreUser.tenant_id == target.tenant_id, m.StoreUser.role == target.role,
                            m.StoreUser.active.is_(True), m.Store.active.is_(True))
    if locked:
        # Store-scoped callers already lock the store before touching users.
        query = query.with_for_update()
    # MySQL's collation can match distinct addresses. Only deliver to the exact stored address.
    users = [user for user in db.scalars(query) if user.email == target.address]
    return users[0] if len(users) == 1 else None


def deliver_code(target, nonce, code, store_name):
    with database.SessionLocal() as db:
        row = db.get(m.EmailChallenge, target.key)
        if not row or row.nonce != nonce or row.expires_at <= utcnow():
            return
        user = eligible_account(db, target)
        if not user:
            return
        user_id = user.id
    if email.deliver(target.address, "Your OneVisit Grocery password reset code",
                     f"Use {code} to reset your password for {store_name}.\n"
                     "This code expires in 5 minutes. If you did not request it, ignore this email.",
                     event=target.purpose):
        with database.SessionLocal.begin() as db:
            row = db.get(m.EmailChallenge, target.key, with_for_update=True)
            if not row or row.nonce != nonce:
                return
            row.user_id = user_id
            row.delivered = True
            row.expires_at = utcnow() + CODE_LIFETIME


def consume_code(db, target, code):
    row = db.get(m.EmailChallenge, target.key, with_for_update=True)
    now = utcnow()
    if not row or row.used or row.expires_at <= now or row.attempts >= MAX_ATTEMPTS:
        return None
    row.attempts += 1
    matches = hmac.compare_digest(row.code_digest, fingerprint("email-code", target.key, row.nonce, code))
    if not matches or not row.delivered:
        return None
    row.used = True
    return row


def create_reset_token(row):
    token = secrets.token_urlsafe(32)
    row.reset_digest = fingerprint("password-reset-token", row.key, row.nonce, token)
    row.expires_at = utcnow() + CODE_LIFETIME
    return token


def consume_reset_token(db, target, token):
    row = db.get(m.EmailChallenge, target.key, with_for_update=True)
    if (not row or not row.reset_digest or row.expires_at <= utcnow()
            or not hmac.compare_digest(row.reset_digest, fingerprint("password-reset-token", row.key, row.nonce, token))):
        return None
    row.reset_digest = None
    return row

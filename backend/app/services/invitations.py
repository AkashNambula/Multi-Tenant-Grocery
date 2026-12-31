from datetime import timedelta
import re
import secrets

from .. import auth, models as m
from ..config import settings
from ..database import utcnow
from ..repositories import fail, shop_member
from . import email

LIFETIME = timedelta(hours=24)


def send(db, tasks, store, user, origin):
    raw = secrets.token_urlsafe(32)
    invitation = db.get(m.ShopInvitation, user.id, with_for_update=True)
    if invitation is None:
        invitation = m.ShopInvitation(user_id=user.id, tenant_id=store.id)
        db.add(invitation)
    invitation.email = user.email
    invitation.digest = auth.digest(raw)
    invitation.expires_at = utcnow() + LIFETIME
    invitation.used_at = None
    storefront = f"https://{store.slug}.{settings.app_base_domain}"
    if settings.app_env != "production" and re.fullmatch(r"http://(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?", origin or ""):
        storefront = origin + "/store/" + store.slug
    admin = storefront + "/admin"
    tasks.add_task(email.deliver, user.email, "Your Shop Admin account has been created",
                   f"Store: {store.name}\nUsername: {user.username}\nCustomer storefront: {storefront}\n"
                   f"Shop Admin portal: {admin}\n\nSet your password within 24 hours:\n"
                   f"{admin}/setup-password#{raw}", event="shop-admin-invitation")


def redeem(db, store, values):
    member = shop_member(db, store)
    user = db.get(m.User, member.id, with_for_update=True) if member and member.active else None
    invitation = db.get(m.ShopInvitation, user.id, with_for_update=True) if user else None
    now = utcnow()
    if (not invitation or invitation.tenant_id != store.id or invitation.email != user.email
            or invitation.used_at or invitation.expires_at <= now
            or not secrets.compare_digest(invitation.digest, auth.digest(values.token))):
        fail("This password setup link is invalid or expired. Ask your Super Admin for a new link.")
    user.password_hash = auth.hash_password(values.password)
    user.email_verified = True
    invitation.used_at = now
    auth.revoke_user(db, user.id)
    return user

import json
from datetime import timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import select

from . import models as m


DEMO_SLUG = "demo"

DEFAULT_MODULES = ("dashboard", "products", "categories", "inventory", "orders", "customers",
                   "banners", "reports", "settings")
ALIASES = {"sri-lakshmi-kirana": "lakshmi", "fresh-mart": "freshmart", "venkateswara-supermarket": "venkateswara"}
RESERVED = set("admin api www mail smtp ftp support help auth login dashboard assets static cdn dev staging test localhost status app portal".split()) | set(ALIASES) | {DEMO_SLUG}


def uid():
    return uuid4().hex


def iso(value):
    return value.replace(tzinfo=timezone.utc).isoformat()


def parsed_time(value):
    from datetime import datetime
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc).replace(tzinfo=None)


def rounded(value):
    return Decimal(value).quantize(Decimal(".01"), rounding=ROUND_HALF_UP)


def fail(message, status=400):
    raise HTTPException(status, message)


def tenant_rows(db, entity, store, *conditions, order=()):
    query = select(entity).where(entity.tenant_id == store.id, *conditions)
    if order:
        query = query.order_by(*order)
    return list(db.scalars(query))


def resolve_store(db, slug, *, locked=False, allow_inactive=False):
    if slug.lower() == DEMO_SLUG:
        fail("This demo is read-only.", 403)
    query = select(m.Store).where(m.Store.slug == ALIASES.get(slug, slug))
    if locked:
        query = query.with_for_update().execution_options(populate_existing=True)
    store = db.scalar(query)
    if not store:
        fail("Store not found.", 404)
    if not store.active and not allow_inactive:
        fail("Store unavailable.", 410)
    return store


def membership(db, store, user_id, role):
    record = db.get(m.StoreUser, (store.id, user_id))
    return record if record and record.active and record.role == role else None


def shop_member(db, store):
    return db.scalar(select(m.StoreUser).where(m.StoreUser.tenant_id == store.id, m.StoreUser.role == "shop-admin"))


def modules(member):
    return list(member.modules if member.modules is not None else DEFAULT_MODULES)


def audit(db, actor, action, target, store=None):
    db.add(m.AuditLog(id=uid(), tenant_id=store.id if store else None, actor_id=actor.id if actor else None,
                      action=action, target=str(target)[:100]))


def location_key(location):
    return json.dumps([location.area.strip().lower(), location.city.strip().lower(), location.pin],
                      separators=(",", ":"), ensure_ascii=False)


def keyed(db, model, store, id, description):
    row = db.get(model, (store.id, id))
    if row is None:
        fail(f"{description} unavailable.", 404)
    return row

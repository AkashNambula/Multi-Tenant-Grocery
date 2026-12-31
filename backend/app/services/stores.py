import re
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select

from .. import models as m, schemas as s
from ..auth import hash_password, revoke_user
from ..config import settings
from ..repositories import DEFAULT_MODULES, RESERVED, fail, location_key, shop_member, tenant_rows, uid
from . import email
from .uploads import publish

INDIA = ZoneInfo("Asia/Kolkata")
STORE_OWNED_FIELDS = {"owner", "nameTe", "mobile", "email", "whatsapp", "address", "logo", "banner", "theme", "previousTheme"}
SETTINGS_FIELDS = {"available", "hours"}


def parse_hours(value):
    parts = re.split(r"\s*[-–—]\s*", value.strip())
    if len(parts) != 2:
        return
    parsed = []
    for part in parts:
        match = re.fullmatch(r"(\d{1,2}):([0-5]\d)\s*(AM|PM)?", part, re.I)
        if not match:
            return
        hour, minute, period = match.groups()
        hour = int(hour)
        if not (1 <= hour <= 12 if period else 0 <= hour <= 23):
            return
        if period:
            hour = hour % 12 + (12 if period.upper() == "PM" else 0)
        parsed.append(hour * 60 + int(minute))
    if parsed[0] != parsed[1]:
        return tuple(parsed)


def taking_orders(db, store, now=None):
    config = db.get(m.StoreSettings, store.id)
    if not store.active or not config:
        return False
    if config.availability != "automatic":
        return config.availability == "open"
    now = (now or datetime.now(INDIA)).astimezone(INDIA)
    current = db.get(m.BusinessHours, (store.id, now.weekday()))
    previous = db.get(m.BusinessHours, (store.id, (now.weekday() - 1) % 7))
    minute = now.hour * 60 + now.minute
    if current and current.opens <= minute and (current.opens > current.closes or minute < current.closes):
        return True
    if previous and previous.opens > previous.closes and minute < previous.closes:
        return True
    if current or previous:
        return False
    return config.details.get("available", True)


def update_hours(db, store, value, *, legacy=False):
    parsed = parse_hours(value or "")
    if value and not parsed and not legacy:
        fail("Enter valid business hours, such as 08:00 - 21:00.")
    for day in range(7):
        row = db.get(m.BusinessHours, (store.id, day))
        if not parsed:
            if row:
                db.delete(row)
            continue
        if row:
            row.opens, row.closes = parsed
        else:
            db.add(m.BusinessHours(tenant_id=store.id, weekday=day, opens=parsed[0], closes=parsed[1]))


def apply_settings(db, store, actor, data, *, trusted_demo=False, legacy=False):
    old = store.details
    details = {**old, **{key: value for key, value in data.items() if key in STORE_OWNED_FIELDS}}
    for key in {"logo", "banner"} & data.keys():
        if details[key] != old.get(key):
            details[key] = publish(db, store, actor, details[key], key, trusted_demo=trusted_demo)
    store.details = details
    if "name" in data:
        store.name = data["name"]
    config = db.get(m.StoreSettings, store.id)
    if not config:
        config = m.StoreSettings(tenant_id=store.id, details={"available": True, "hours": ""})
        db.add(config)
        db.flush()
    for key, column in [("delivery", "delivery"), ("minimum", "minimum"), ("freeAbove", "free_above"),
                        ("availability", "availability")]:
        if key in data and data[key] is not None:
            setattr(config, column, data[key])
    if "hours" in data:
        update_hours(db, store, data["hours"], legacy=legacy)
    config.details = {**config.details, **{key: value for key, value in data.items() if key in SETTINGS_FIELDS}}
    return config


def save_store(db, actor, values: s.StoreWrite, *, demo=False, tasks=None):
    store = db.get(m.Store, values.id, with_for_update=True)
    if store and store.slug != values.slug:
        fail("The store slug cannot be changed after creation.")
    if values.slug in RESERVED:
        fail("This subdomain is reserved for platform services.")
    existing_slug = db.scalar(select(m.Store.id).where(m.Store.slug == values.slug, m.Store.id != values.id))
    if existing_slug:
        fail("This store slug is already in use.", 409)
    member = shop_member(db, store) if store else None
    user = db.get(m.User, member.id) if member else None
    username = values.username.lower()
    if db.scalar(select(m.User.id).where(m.User.username == username, m.User.id != (user.id if user else ""))):
        fail("This Shop Admin username is already assigned.", 409)
    if not store:
        store = m.Store(id=values.id, slug=values.slug, name=values.name, active=values.active, details={})
        db.add(store)
        db.flush()
    data = values.model_dump(exclude_none=True)
    if member:
        data.pop("theme", None)
    apply_settings(db, store, actor, data, trusted_demo=demo, legacy=demo)
    if not user:
        if not values.password and not demo:
            fail("Set a password for the new Shop Admin.")
        if not values.adminEmail and not demo:
            fail("Enter an email address for the new Shop Admin.")
        user = m.User(id=uid(), role="shop-admin", username=username, name=values.owner,
                      email=values.adminEmail or "",
                      password_hash=hash_password(values.password) if values.password else None)
        db.add(user)
        db.flush()
        member = m.StoreUser(tenant_id=store.id, id=user.id, role=user.role, active=values.adminEnabled,
                             modules=list(DEFAULT_MODULES) if values.adminModules is None else values.adminModules)
        db.add(member)
        if tasks:
            notify_admin(tasks, store, user, created=True)
    else:
        if values.password or user.username != username or member.active != values.adminEnabled or store.active != values.active:
            revoke_user(db, user.id)
        member.active = values.adminEnabled
        if values.adminModules is not None:
            member.modules = values.adminModules
        user.name = values.owner
        user.username = username
        if values.adminEmail is not None and values.adminEmail != user.email:
            if not values.adminEmail:
                fail("Enter an email address for this Shop Admin account.")
            user.email = values.adminEmail
            revoke_user(db, user.id)
            if tasks:
                notify_admin(tasks, store, user, created=False)
        if values.password:
            user.password_hash = hash_password(values.password)
    store.active = values.active
    if not store.active:
        for entry in tenant_rows(db, m.StoreUser, store, m.StoreUser.role == "customer"):
            revoke_user(db, entry.id)
    return store


def notify_admin(tasks, store, user, *, created):
    subject = "Your Shop Admin account has been created" if created else "Your Shop Admin email address was updated"
    tasks.add_task(email.deliver, user.email, subject,
                   f"Store: {store.name}\nUsername: {user.username}\n\n"
                   f"Sign in at https://{store.slug}.{settings.app_base_domain}/admin/login",
                   event="shop-admin-account")


def toggle_store(db, store, active):
    if store.active == active:
        return
    store.active = active
    if not active:
        for member in tenant_rows(db, m.StoreUser, store):
            revoke_user(db, member.id)


def change_theme(store, values):
    current = store.details.get("theme", "espresso")
    if values.expected != current:
        fail("The theme changed in another tab. Refresh and try again.", 409)
    previous = store.details.get("previousTheme")
    if values.next == "undo":
        if not previous:
            fail("There is no previous theme to restore.")
        store.details = {key: val for key, val in {**store.details, "theme": previous}.items() if key != "previousTheme"}
    elif current != values.next:
        store.details = {**store.details, "theme": values.next, "previousTheme": current}


def edit_zone(db, store, original, values):
    existing = db.scalar(select(m.Zone).where(m.Zone.tenant_id == store.id, m.Zone.location_key == original)) if original else None
    if original and not existing:
        fail("This delivery zone is no longer available.", 404)
    if not values:
        if existing:
            db.delete(existing)
        return
    key = location_key(values)
    duplicate = db.scalar(select(m.Zone).where(m.Zone.tenant_id == store.id, m.Zone.location_key == key))
    if duplicate and (not existing or existing.id != duplicate.id):
        fail("A zone already exists for this area, city and PIN.", 409)
    row = existing or m.Zone(tenant_id=store.id, id=uid())
    row.location_key = key
    for field, val in values.model_dump().items():
        setattr(row, field, val)
    if not existing:
        db.add(row)

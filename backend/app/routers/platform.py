from fastapi import APIRouter, BackgroundTasks, Query, Request, Response
from sqlalchemy import func, or_, select

from .. import models as m, schemas as s
from ..auth import require
from ..dependencies import Db
from ..repositories import audit, fail, shop_member
from ..services import email, invitations, otp, stores, views

router = APIRouter(prefix="/platform", tags=["Super Admin"])


@router.get("/workspace")
def workspace(request: Request, db: Db):
    actor = require(request, db, "super-admin")
    result = views.empty(db, private=True)
    result["recoveryEmail"] = actor.user.email
    result["tenants"] = [views.store_view(db, store, scope="platform") for store in
                         db.scalars(select(m.Store).order_by(m.Store.created_at, m.Store.id))]
    return result


@router.patch("/recovery-email", status_code=204)
def recovery_email(request: Request, values: s.RecoveryEmail, db: Db):
    actor = require(request, db, "super-admin")
    db.refresh(actor.user, with_for_update=True)
    if db.scalar(select(m.User.id).where(m.User.role == "super-admin", m.User.id != actor.id,
                                        m.User.email == values.email).limit(1)):
        fail("This recovery email is already assigned.", 409)
    actor.user.email = values.email
    audit(db, actor, "set_recovery_email", actor.id)


@router.get("/stores")
def search_stores(request: Request, db: Db, q: str = Query("", max_length=200), active: bool | None = None,
                  page: int = Query(1, ge=1, le=100000), size: int = Query(20, ge=1, le=100)):
    require(request, db, "super-admin")
    conditions = []
    if q:
        conditions.append(or_(m.Store.name.contains(q, autoescape=True), m.Store.slug.contains(q, autoescape=True),
                              m.Store.details["owner"].as_string().contains(q, autoescape=True)))
    if active is not None:
        conditions.append(m.Store.active.is_(active))
    query = select(m.Store).where(*conditions).order_by(m.Store.created_at, m.Store.id)
    count = db.scalar(select(func.count()).select_from(m.Store).where(*conditions))
    return {"items": [views.store_view(db, row, scope="platform") for row in db.scalars(query.offset((page-1)*size).limit(size))],
            "page": page, "count": count}


@router.put("/stores/{store_id}")
def save_store(store_id: s.Id, request: Request, values: s.StoreWrite, tasks: BackgroundTasks, db: Db):
    actor = require(request, db, "super-admin")
    if store_id != values.id:
        fail("Invalid store ID.")
    store = stores.save_store(db, actor, values, tasks=tasks, origin=request.headers.get("origin"))
    audit(db, actor, "save_store", store.id, store)
    return {"id": store.id, "slug": store.slug}


def platform_store(db, store_id):
    row = db.get(m.Store, store_id, with_for_update=True)
    if not row:
        fail("Store unavailable.", 404)
    return row


@router.post("/stores/{store_id}/invitation", status_code=204)
def resend_invitation(store_id: s.Id, request: Request, tasks: BackgroundTasks, db: Db):
    actor = require(request, db, "super-admin")
    store = platform_store(db, store_id)
    member = shop_member(db, store)
    user = db.get(m.User, member.id) if member else None
    if not store.active or not member or not member.active or not user or not user.email:
        fail("Enable the store and assign a Shop Admin email before sending a setup link.")
    if not email.configured():
        fail("Email delivery is unavailable. Try again later.", 503)
    if not otp.allowed(db, otp.fingerprint("resend-shop-invitation", store.id), 3):
        return Response(status_code=429, headers={"Retry-After": "900"})
    invitations.send(db, tasks, store, user, request.headers.get("origin"))
    audit(db, actor, "resend_shop_invitation", user.id, store)


@router.patch("/stores/{store_id}/activation", status_code=204)
def activate(store_id: s.Id, request: Request, values: s.Activation, db: Db):
    actor = require(request, db, "super-admin")
    store = platform_store(db, store_id)
    stores.toggle_store(db, store, values.active)
    audit(db, actor, "activate_store" if values.active else "deactivate_store", store.id, store)


@router.patch("/stores/{store_id}/theme", status_code=204)
def theme(store_id: s.Id, request: Request, values: s.ThemeEdit, db: Db):
    actor = require(request, db, "super-admin")
    store = platform_store(db, store_id)
    stores.change_theme(store, values)
    audit(db, actor, "store_theme", store.id, store)


@router.put("/settings", status_code=204)
def settings(request: Request, values: s.PlatformProfile, db: Db):
    actor = require(request, db, "super-admin")
    row = db.get(m.PlatformSettings, 1, with_for_update=True)
    if row:
        row.name, row.email = values.name, values.email
    else:
        db.add(m.PlatformSettings(id=1, name=values.name, email=values.email))
    audit(db, actor, "platform_settings", "platform")


@router.get("/statistics")
def statistics(request: Request, db: Db):
    require(request, db, "super-admin")
    stores = dict(db.execute(select(m.Store.active, func.count()).group_by(m.Store.active)).all())
    admins = dict(db.execute(select(m.StoreUser.active, func.count()).where(m.StoreUser.role == "shop-admin")
                             .group_by(m.StoreUser.active)).all())
    return {"stores": sum(stores.values()), "activeStores": stores.get(True, 0),
            "shopAdmins": sum(admins.values()), "enabledShopAdmins": admins.get(True, 0)}

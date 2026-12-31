from typing import Literal

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import func, select

from .. import auth, models as m, schemas as s
from ..database import utcnow
from ..dependencies import Db
from ..repositories import audit, fail, iso, resolve_store, uid
from ..services import invitations, otp, stores

router = APIRouter(tags=["Business onboarding"])


@router.get("/business")
def business(db: Db):
    row = db.get(m.PlatformSettings, 1)
    return {"email": row.email if row else ""}


@router.post("/business/store-requests", status_code=202)
def submit(request: Request, values: s.StoreApplication, db: Db):
    key = auth.digest(values.email + "\n" + " ".join(values.storeName.casefold().split()))
    if not otp.client_allowed(db, request, "store-request", 5):
        return Response(status_code=429, headers={"Retry-After": "900"})
    if not otp.allowed(db, otp.fingerprint("store-request-email", values.email), 3):
        return Response(status_code=429, headers={"Retry-After": "900"})
    if db.scalar(select(m.StoreRequest.id).where(m.StoreRequest.contact_key == key)) is None:
        db.add(m.StoreRequest(id=uid(), contact_key=key, owner=values.owner, store_name=values.storeName,
                              email=values.email, phone=values.phone, location=values.location,
                              message=values.message, status="pending"))
    return {"message": "Your request was received. We'll contact you at the email address you provided."}


def request_view(row):
    return {"id": row.id, "owner": row.owner, "storeName": row.store_name, "email": row.email,
            "phone": row.phone, "location": row.location, "message": row.message, "status": row.status,
            "reason": row.reason, "storeId": row.store_id, "createdAt": iso(row.created_at),
            "reviewedAt": iso(row.reviewed_at) if row.reviewed_at else None}


@router.get("/platform/store-requests")
def requests(status: Literal["pending", "approved", "rejected"], request: Request, db: Db,
             page: int = Query(1, ge=1, le=100000)):
    auth.require(request, db, "super-admin")
    condition = m.StoreRequest.status == status
    count = db.scalar(select(func.count()).select_from(m.StoreRequest).where(condition))
    query = select(m.StoreRequest).where(condition).order_by(m.StoreRequest.created_at.desc(), m.StoreRequest.id)
    return {"items": [request_view(row) for row in db.scalars(query.offset((page - 1) * 20).limit(20))],
            "total": count}


@router.post("/platform/store-requests/{request_id}/decision")
def decide(request_id: s.Id, values: s.StoreDecision, request: Request, tasks: BackgroundTasks, db: Db):
    actor = auth.require(request, db, "super-admin")
    row = db.get(m.StoreRequest, request_id, with_for_update=True)
    if row is None:
        fail("Store request unavailable.", 404)
    if row.status != "pending":
        if row.status == values.status:
            return request_view(row)
        fail("This request has already been reviewed.", 409)
    store = None
    if values.status == "approved":
        if not values.slug or not values.username:
            fail("Enter a store slug and a Shop Admin username.")
        # Serialize approvals for the same owner even if the proposed stores differ.
        otp.lock_row(db, m.EmailRateLimit, auth.digest("shop-invitation:" + row.email),
                     expires_at=utcnow(), count=0)
        if db.scalar(select(m.User.id).where(m.User.role == "shop-admin", m.User.email == row.email).limit(1)):
            fail("This email is already assigned to a Shop Admin account.", 409)
        try:
            store_values = s.StoreWrite(id="request-" + row.id, slug=values.slug, name=row.store_name, owner=row.owner,
                                        email=row.email, adminEmail=row.email, mobile=row.phone, address=row.location,
                                        username=values.username)
        except ValueError:
            fail("Enter a valid store slug and Shop Admin username.")
        if db.get(m.Store, store_values.id) is not None:
            fail("This store ID is already in use.", 409)
        store = stores.save_store(db, actor, store_values, tasks=tasks, invite=True,
                                  origin=request.headers.get("origin"))
        row.store_id = store.id
    row.status, row.reason, row.reviewed_by, row.reviewed_at = values.status, values.reason, actor.id, utcnow()
    audit(db, actor, values.status + "_store_request", row.id, store)
    return request_view(row)


@router.post("/auth/{slug}/setup-password", status_code=204)
def setup_password(slug: str, values: s.InvitationPassword, request: Request, db: Db):
    store = resolve_store(db, slug, locked=True)
    auth.require_browser_scope(request, "shop-admin", store)
    if not otp.client_allowed(db, request, "shop-setup", 30):
        return Response(status_code=429)
    try:
        user = invitations.redeem(db, store, values)
    except HTTPException as error:
        return JSONResponse({"detail": error.detail}, status_code=error.status_code)
    audit(db, user, "setup_shop_password", user.id, store)

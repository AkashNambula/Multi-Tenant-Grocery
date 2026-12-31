from fastapi import APIRouter, BackgroundTasks, Query, Request
from sqlalchemy import func, or_, select

from .. import models as m, schemas as s
from ..dependencies import Db, authorized_shop
from ..repositories import audit, fail, keyed, membership, uid
from ..services import catalog, orders, stores, views

router = APIRouter(prefix="/stores/{slug}/admin", tags=["Shop Admin"])


@router.get("/workspace")
def workspace(slug: str, request: Request, db: Db):
    store, actor = authorized_shop(request, db, slug, None, write=False)
    return views.shop(db, store, membership(db, store, actor.id, "shop-admin"))


@router.get("/reports")
def reports(slug: str, request: Request, db: Db, days: int = Query(30, ge=1, le=90)):
    store, _ = authorized_shop(request, db, slug, "reports", write=False)
    return views.report(db, store, days)


@router.get("/orders")
def list_orders(slug: str, request: Request, db: Db, q: str = Query("", max_length=200),
                status: s.Status | None = None, page: int = Query(1, ge=1, le=100000), size: int = Query(20, ge=1, le=100)):
    store, _ = authorized_shop(request, db, slug, "orders", write=False)
    conditions = [m.Order.tenant_id == store.id]
    if q:
        conditions.append(or_(m.Order.id.contains(q, autoescape=True), m.Order.details["name"].as_string().contains(q, autoescape=True),
                              m.Order.details["mobile"].as_string().contains(q, autoescape=True)))
    if status:
        conditions.append(m.Order.status == status)
    count = db.scalar(select(func.count()).select_from(m.Order).where(*conditions))
    query = select(m.Order.id).where(*conditions).order_by(m.Order.created_at.desc(), m.Order.id)
    ids = list(db.scalars(query.offset((page - 1) * size).limit(size)))
    return {"items": views.order_views(db, store, only=ids), "page": page, "count": count}


@router.get("/orders/{order_id}")
def order(slug: str, order_id: s.Id, request: Request, db: Db):
    store, _ = authorized_shop(request, db, slug, "orders", write=False)
    orders.get_order(db, store, order_id)
    return views.order_views(db, store, only=[order_id])[0]


@router.patch("/orders/{order_id}/status", status_code=204)
def order_status(slug: str, order_id: s.Id, request: Request, values: s.OrderTransition, tasks: BackgroundTasks, db: Db):
    store, actor = authorized_shop(request, db, slug, "orders")
    orders.transition(db, store, actor, order_id, values.status, tasks)
    audit(db, actor, "order_status", order_id, store)


@router.put("/categories/{category_id}", status_code=204)
def save_category(slug: str, category_id: s.Id, request: Request, values: s.CategoryWrite, db: Db):
    store, actor = authorized_shop(request, db, slug, "categories")
    if category_id != values.id:
        fail("Invalid category ID.")
    catalog.save_category(db, store, actor, values)
    audit(db, actor, "save_category", category_id, store)


@router.delete("/categories/{category_id}", status_code=204)
def archive_category(slug: str, category_id: s.Id, request: Request, db: Db):
    store, actor = authorized_shop(request, db, slug, "categories")
    row = keyed(db, m.Category, store, category_id, "Category")
    row.archived, row.active = True, False
    audit(db, actor, "archive_category", category_id, store)


@router.put("/products/{product_id}", status_code=204)
def save_product(slug: str, product_id: s.Id, request: Request, values: s.ProductWrite, db: Db):
    store, actor = authorized_shop(request, db, slug, "products")
    if product_id != values.id:
        fail("Invalid product ID.")
    catalog.save_product(db, store, actor, values)
    audit(db, actor, "save_product", product_id, store)


@router.post("/product-import", status_code=204)
def import_products(slug: str, request: Request, values: s.ProductImport, db: Db):
    store, actor = authorized_shop(request, db, slug, "products")
    for row in values.products:
        catalog.save_product(db, store, actor, row, create_only=True)
    audit(db, actor, "import_products", len(values.products), store)


@router.patch("/products/{product_id}/activation", status_code=204)
def activate(slug: str, product_id: s.Id, request: Request, values: s.Activation, db: Db):
    store, actor = authorized_shop(request, db, slug, "products")
    row = keyed(db, m.Product, store, product_id, "Product")
    if row.archived:
        fail("This product has been archived.", 409)
    row.active = values.active
    audit(db, actor, "activate_product" if row.active else "deactivate_product", product_id, store)


@router.delete("/products/{product_id}", status_code=204)
def archive_product(slug: str, product_id: s.Id, request: Request, db: Db):
    store, actor = authorized_shop(request, db, slug, "products")
    row = keyed(db, m.Product, store, product_id, "Product")
    row.archived, row.active = True, False
    audit(db, actor, "archive_product", product_id, store)


@router.patch("/products/{product_id}/variants/{variant_id}/stock", status_code=204)
def stock(slug: str, product_id: s.Id, variant_id: s.Id, request: Request, values: s.StockAdjust, db: Db):
    store, actor = authorized_shop(request, db, slug, "inventory")
    catalog.update_stock(db, store, product_id, variant_id, values)
    audit(db, actor, "adjust_stock", variant_id, store)


@router.patch("/products/{product_id}/variants/{variant_id}/stock-status", status_code=204)
def stock_status(slug: str, product_id: s.Id, variant_id: s.Id, request: Request, values: s.StockOverride, db: Db):
    store, actor = authorized_shop(request, db, slug, "inventory")
    catalog.update_stock(db, store, product_id, variant_id, values)
    audit(db, actor, "stock_override", variant_id, store)


@router.patch("/settings", status_code=204)
def update_settings(slug: str, request: Request, values: s.SettingsEdit, db: Db):
    store, actor = authorized_shop(request, db, slug, None)
    module = membership(db, store, actor.id, "shop-admin").modules
    data = values.model_dump(exclude_none=True)
    if ("banner" in data and "banners" not in module) or (data.keys() - {"banner"} and "settings" not in module):
        fail("You do not have access to change these settings.", 403)
    stores.apply_settings(db, store, actor, data)
    audit(db, actor, "shop_settings", store.id, store)


@router.patch("/zones", status_code=204)
def zone(slug: str, request: Request, values: s.ZoneEdit, db: Db):
    store, actor = authorized_shop(request, db, slug, "settings")
    stores.edit_zone(db, store, values.original, values.values)
    audit(db, actor, "delivery_zone", store.id, store)


def change_coupon(db, store, actor, values, id=None):
    coupon = keyed(db, m.Coupon, store, id, "Coupon") if id else None
    duplicate = db.scalar(select(m.Coupon.id).where(m.Coupon.tenant_id == store.id,
                         m.Coupon.code == values.code, m.Coupon.id != (id or "")))
    if duplicate:
        fail("This coupon code is already in use at this store.", 409)
    if not coupon:
        coupon = m.Coupon(id=uid(), tenant_id=store.id)
        db.add(coupon)
    for key, value in values.model_dump().items():
        setattr(coupon, key, value)
    audit(db, actor, "save_coupon", coupon.id, store)


@router.post("/coupons", status_code=204)
def create_coupon(slug: str, request: Request, values: s.CouponWrite, db: Db):
    store, actor = authorized_shop(request, db, slug, "coupons")
    change_coupon(db, store, actor, values)


@router.put("/coupons/{coupon_id}", status_code=204)
def update_coupon(slug: str, coupon_id: s.Id, request: Request, values: s.CouponWrite, db: Db):
    store, actor = authorized_shop(request, db, slug, "coupons")
    change_coupon(db, store, actor, values, coupon_id)

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import case, func, select

from .. import models as m
from ..repositories import iso, modules, shop_member, tenant_rows
from .customers import guest_id
from .orders import cart_rows, line_json
from .stores import INDIA


def platform_settings(db, private=False):
    settings = db.get(m.PlatformSettings, 1)
    return {"name": settings.name if settings else "DailyBasket", "email": settings.email if private and settings else ""}


def store_view(db, store, *, scope="public"):
    config = db.get(m.StoreSettings, store.id)
    member = shop_member(db, store)
    access = modules(member) if member else []
    common = {key: store.details.get(key, "") for key in ("address", "logo", "mobile", "whatsapp")}
    result = {**common, "id": store.id, "slug": store.slug, "name": store.name, "active": store.active,
              "available": config.details.get("available", True), "availability": config.availability,
              "hours": config.details.get("hours", ""), "delivery": float(config.delivery),
              "minimum": float(config.minimum), "freeAbove": float(config.free_above),
              "adminEnabled": bool(member and member.active),
              "adminModules": access if scope != "public" else (["coupons"] if "coupons" in access else []),
              "owner": "", "username": "", "email": ""}
    for key in ("nameTe", "theme", "banner"):
        if key in store.details:
            result[key] = store.details[key]
    if scope == "platform":
        result.update({key: store.details.get(key, "") for key in ("owner", "email")})
        if "previousTheme" in store.details:
            result["previousTheme"] = store.details["previousTheme"]
    if scope in {"platform", "shop"} and member:
        admin = db.get(m.User, member.id)
        result["username"] = admin.username
        if scope == "platform":
            result["adminEmail"] = admin.email
    if scope == "shop" and "settings" in access:
        result["email"] = store.details.get("email", "")
        result.update({k: v for k, v in config.details.items() if k == "deliveryAreas"})
    if scope != "directory":
        rules = tenant_rows(db, m.Zone, store, *([] if scope == "platform" or (scope == "shop" and "settings" in access) else [m.Zone.active.is_(True)]),
                            order=(m.Zone.created_at,))
        result["deliveryRules"] = [{"area": row.area, "city": row.city, "pin": row.pin, "delivery": float(row.delivery),
                                    "minimum": float(row.minimum), "active": row.active} for row in rules]
    return result


def directory(db):
    rows = db.scalars(select(m.Store).where(m.Store.active.is_(True)).order_by(m.Store.created_at, m.Store.id))
    return [store_view(db, row, scope="directory") for row in rows]


def empty(db, *, private=False):
    return {"tenants": [], "categories": [], "products": [], "customers": [], "orders": [], "stock": [],
            "carts": {}, "wishlists": {}, "intents": {}, "superSettings": platform_settings(db, private)}


def category_view(row):
    return {**row.details, "id": row.id, "tenantId": row.tenant_id, "name": row.name, "active": row.active,
            "sort": row.sort, "archived": row.archived}


def catalog(db, store, *, private=False, categories_only=False, selected=None):
    category_conditions = [] if private else [m.Category.active.is_(True), m.Category.archived.is_(False)]
    categories = tenant_rows(db, m.Category, store, *category_conditions, order=(m.Category.sort, m.Category.created_at))
    if categories_only:
        return [category_view(row) for row in categories], []
    conditions = [] if private else [
        m.Product.active.is_(True), m.Product.archived.is_(False), m.Product.category_id.in_([row.id for row in categories])
    ]
    if selected is not None:
        conditions.append(m.Product.id.in_(selected))
    products = tenant_rows(db, m.Product, store, *conditions, order=(m.Product.created_at.desc(), m.Product.id))
    product_ids = [product.id for product in products]
    if not product_ids:
        return [category_view(row) for row in categories], []
    variants = tenant_rows(db, m.Variant, store, m.Variant.product_id.in_(product_ids),
                           *([] if private else [m.Variant.archived.is_(False)]), order=(m.Variant.position,))
    inventories = {(row.product_id, row.variant_id): row for row in
                   tenant_rows(db, m.Inventory, store, m.Inventory.product_id.in_(product_ids))}
    packs = defaultdict(list)
    for variant in variants:
        inventory = inventories[variant.product_id, variant.id]
        pack = {"id": variant.id, "size": variant.size, "unit": variant.unit, "mrp": float(variant.mrp),
                "price": float(variant.price), "stock": float(inventory.stock), "archived": variant.archived}
        if inventory.override:
            pack["stockOverride"] = inventory.override
        packs[variant.product_id].append(pack)
    images = defaultdict(list)
    for row in tenant_rows(db, m.ProductImage, store, m.ProductImage.product_id.in_(product_ids), order=(m.ProductImage.position,)):
        images[row.product_id].append(row.reference)
    result = [{**row.details, "id": row.id, "tenantId": store.id, "name": row.name, "brand": row.brand, "sku": row.sku,
               "categoryId": row.category_id, "active": row.active, "archived": row.archived,
               "min": row.minimum, "max": row.maximum, "low": row.low, "createdAt": iso(row.created_at),
               "image": images[row.id][0] if images[row.id] else "", "images": images[row.id], "variants": packs[row.id]}
              for row in products]
    return [category_view(row) for row in categories], result


def customers(db, store, customer_id=None):
    conditions = [m.StoreUser.id == customer_id] if customer_id else []
    users = list(db.scalars(select(m.User).join(m.StoreUser, m.StoreUser.id == m.User.id)
                           .where(m.StoreUser.tenant_id == store.id, m.StoreUser.role == "customer", *conditions)))
    addresses = defaultdict(list)
    for address in tenant_rows(db, m.CustomerAddress, store, m.CustomerAddress.customer_id.in_([user.id for user in users]),
                               order=(m.CustomerAddress.created_at,)):
        addresses[address.customer_id].append({"id": address.id, **address.details})
    return [{"tenantId": store.id, "id": user.id, "name": user.name, "email": user.email,
             "mobile": user.mobile, "addresses": addresses[user.id]} for user in users]


def order_views(db, store, *, customer_id=None, only=None):
    conditions = []
    if customer_id:
        conditions.append(m.Order.customer_id == customer_id)
    if only is not None:
        conditions.append(m.Order.id.in_(only))
    rows = tenant_rows(db, m.Order, store, *conditions, order=(m.Order.created_at.desc(), m.Order.id))
    ids = [row.id for row in rows]
    items, histories = defaultdict(list), defaultdict(list)
    for item in tenant_rows(db, m.OrderItem, store, m.OrderItem.order_id.in_(ids), order=(m.OrderItem.position,)):
        items[item.order_id].append({**item.details, **line_json(item), "mrp": float(item.mrp), "price": float(item.price)})
    for event in tenant_rows(db, m.OrderStatusHistory, store, m.OrderStatusHistory.order_id.in_(ids), order=(m.OrderStatusHistory.created_at,)):
        histories[event.order_id].append({"status": event.status, "date": iso(event.created_at)})
    return [{**row.details, "id": row.id, "tenantId": store.id, "customerId": row.customer_id, "status": row.status,
             "date": iso(row.created_at), "subtotal": float(row.subtotal), "discount": float(row.discount),
             "delivery": float(row.delivery), "total": float(row.total), "items": items[row.id],
             "history": histories[row.id], "payment": "Cash on Delivery"} for row in rows]


def report(db, store, days):
    today = datetime.now(INDIA).date()
    first = today - timedelta(days=days - 1)
    midnight = datetime.combine(first, datetime.min.time()).replace(tzinfo=INDIA)
    # Order timestamps are stored in UTC regardless of the database or host timezone.
    start = midnight.astimezone(timezone.utc).replace(tzinfo=None)
    rows = db.execute(select(m.Order.id, m.Order.status, m.Order.total, m.Order.created_at)
                      .where(m.Order.tenant_id == store.id, m.Order.created_at >= start))
    daily, outcomes, sales = defaultdict(Decimal), defaultdict(int), {}
    delivered_ids = []
    for row in rows:
        outcomes[row.status] += 1
        if row.status == "Delivered":
            day = row.created_at.replace(tzinfo=timezone.utc).astimezone(INDIA).date().isoformat()
            daily[day] += row.total
            delivered_ids.append(row.id)
    for row in tenant_rows(db, m.OrderItem, store, m.OrderItem.order_id.in_(delivered_ids)):
        item = sales.setdefault(row.product_id, {"name": row.details["name"], "nameTe": row.details.get("nameTe"), "total": Decimal(0)})
        item["total"] += row.price * row.count
    return {"placed": sum(outcomes.values()), "delivered": len(delivered_ids), "sales": sum(daily.values()),
            "daily": [{"date": (first + timedelta(days=i)).isoformat(), "sales": daily[(first + timedelta(days=i)).isoformat()]}
                      for i in range(days)], "outcomes": outcomes,
            "products": sorted(sales.values(), key=lambda item: item["total"], reverse=True)[:5]}


def storefront(db, request, response, store, actor):
    result = empty(db)
    result["tenants"] = [store_view(db, store)]
    result["categories"], result["products"] = catalog(db, store)
    result["sampleReviews"] = {row.id: {"rating": row.rating, "text": row.text}
                               for row in tenant_rows(db, m.CatalogSampleReview, store)}
    result["salesCounts"] = dict(db.execute(select(m.OrderItem.product_id, func.sum(case((m.OrderItem.grams.is_not(None), m.OrderItem.grams / 1000), else_=m.OrderItem.count)))
        .join(m.Order, (m.Order.tenant_id == m.OrderItem.tenant_id) & (m.Order.id == m.OrderItem.order_id))
        .where(m.Order.tenant_id == store.id, m.Order.status == "Delivered").group_by(m.OrderItem.product_id)).all())
    customer_id = actor.id if actor else None
    result["reviews"] = [
        {"id": row.id, "tenantId": store.id, "productId": row.product_id,
         "customerId": row.customer_id if customer_id == row.customer_id else "",
         "orderId": row.order_id if customer_id == row.customer_id else "", "rating": row.rating,
         "updatedAt": iso(row.updated_at), **row.details}
        for row in tenant_rows(db, m.Review, store, order=(m.Review.updated_at.desc(),))
    ]
    if actor:
        key = store.id + "::" + customer_id
        result["customers"] = customers(db, store, customer_id)
        result["orders"] = order_views(db, store, customer_id=customer_id)
        result["carts"][key] = [line_json(row) for row in cart_rows(db, store, customer_id)]
        result["wishlists"][key] = [row.product_id for row in tenant_rows(db, m.Wishlist, store, m.Wishlist.customer_id == customer_id)]
    else:
        guest = guest_id(request, response)
        result["wishlists"][store.id + "::guest"] = [row.product_id for row in tenant_rows(db, m.GuestWishlist, store, m.GuestWishlist.guest_id == guest)]
    return result


def shop(db, store, member):
    result = empty(db)
    result["tenants"] = [store_view(db, store, scope="shop")]
    access = set(modules(member))
    if access & {"products", "categories", "inventory"}:
        result["categories"], result["products"] = catalog(db, store, private=True,
                                                            categories_only=not bool(access & {"products", "inventory"}))
    if "inventory" in access:
        query = select(m.InventoryTransaction).where(m.InventoryTransaction.tenant_id == store.id)
        rows = db.scalars(query.order_by(m.InventoryTransaction.created_at.desc()).limit(200))
        result["stock"] = [{**row.details, "id": row.id, "tenantId": store.id, "date": iso(row.created_at),
                            "from": float(row.previous), "to": float(row.current)} for row in rows]
    if "orders" in access:
        result["orders"] = order_views(db, store)
    if "customers" in access:
        result["customers"] = customers(db, store)
    if "coupons" in access:
        result["coupons"] = [{"id": row.id, "tenantId": store.id, "name": row.name, "code": row.code,
                              "kind": row.kind, "value": float(row.value), "active": row.active}
                             for row in tenant_rows(db, m.Coupon, store, order=(m.Coupon.created_at.desc(),))]
    return result

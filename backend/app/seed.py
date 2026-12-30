"""Explicit demo seeding and insert-only browser migration."""
import base64
from decimal import Decimal
from datetime import timedelta
import io
import json
from pathlib import Path
from types import SimpleNamespace

from sqlalchemy import select

from . import models as m, schemas as s
from .auth import digest, hash_password
from .config import ROOT, settings
from .database import utcnow
from .repositories import ALIASES, parsed_time, uid
from .services import catalog, customers, orders, stores, uploads


KNOWN_DEMO_PASSWORD = "Demo1234!"
LEGACY_STATUS = {"Pending": "Order received", "Confirmed": "Order received", "Packing": "Packed"}


def demo_seed_data():
    return json.loads((ROOT / "data" / "demo.json").read_text(encoding="utf-8"))


def seed_demo(db):
    if settings.app_env == "production":
        raise ValueError("Demo accounts are available only in development and testing.")
    if db.get(m.ImportRecord, "demo-v1"):
        return False
    apply_data(db, demo_seed_data(), demo=True)
    db.add(m.ImportRecord(id="demo-v1"))
    return True


def actor_for_import(db, demo):
    user = db.scalar(select(m.User).where(m.User.username == "superadmin", m.User.role == "super-admin"))
    if not user:
        user = m.User(id=uid(), username="superadmin", role="super-admin", name="Platform Administrator",
                      password_hash=hash_password(KNOWN_DEMO_PASSWORD) if demo else None)
        db.add(user)
        db.flush()
    return user


def input_fields(schema, data):
    return {key: value for key, value in data.items() if key in schema.model_fields}


def imported_image(db, store, actor, purpose, reference, assets):
    if not reference or uploads.DEMO_IMAGE.fullmatch(reference):
        return reference or ""
    value = assets.get(reference, reference)
    if isinstance(value, str) and value.startswith("data:image/") and ";base64," in value:
        metadata, payload = value.split(";base64,", 1)
        if len(payload) > settings.app_max_upload_bytes * 4 // 3 + 8:
            raise ValueError("A legacy image is larger than the API limit.")
        uploaded = SimpleNamespace(file=io.BytesIO(base64.b64decode(payload, validate=True)), content_type=metadata[5:])
        return uploads.save_upload(db, store.id, actor, purpose, uploaded)
    raise ValueError("A legacy image is missing from the browser export or uses an unsupported source.")


def insert_order(db, store, data, customer_id):
    status = LEGACY_STATUS.get(data["status"], data["status"])
    if status not in orders.STEPS or data.get("payment", "Cash on Delivery") != "Cash on Delivery":
        raise ValueError("Invalid legacy order status or payment method.")
    created = parsed_time(data["date"])
    order = m.Order(tenant_id=store.id, id=data["id"], customer_id=customer_id, status=status,
                    subtotal=Decimal(str(data["subtotal"])), discount=Decimal(str(data["discount"])),
                    delivery=Decimal(str(data["delivery"])), total=Decimal(str(data["total"])), created_at=created,
                    details={key: value for key, value in data.items() if key in
                             {"name", "mobile", "address", "instructions", "notes", "coupon"}})
    db.add(order)
    db.flush()
    for position, item in enumerate(data["items"]):
        db.add(m.OrderItem(tenant_id=store.id, order_id=order.id, position=position, product_id=item["productId"],
                           variant_id=item["variantId"], count=item["quantity"], grams=item.get("weightGrams"),
                           mrp=Decimal(str(item["mrp"])), price=Decimal(str(item["price"])), created_at=created,
                           details={key: item[key] for key in ("name", "nameTe", "pack") if key in item}))
    payment_status = "Paid" if status == "Delivered" else "Cancelled" if status == "Cancelled" else "Unpaid"
    db.add(m.Payment(tenant_id=store.id, id=order.id, amount=order.total, status=payment_status, created_at=created))
    db.add(m.OrderStatusHistory(tenant_id=store.id, id=uid(), order_id=order.id, status=status, created_at=created))


def apply_data(db, data, *, demo=False, assets=None):
    assets = assets or {}
    counters = {"inserted": 0, "skipped": 0, "locked": 0}
    actor = actor_for_import(db, demo)
    if not db.get(m.PlatformSettings, 1):
        profile = s.PlatformProfile.model_validate(data.get("superSettings", {"name": "DailyBasket", "email": ""}))
        db.add(m.PlatformSettings(id=1, name=profile.name, email=profile.email))
    customer_ids = {}
    seed_time = utcnow()
    for raw in data["tenants"]:
        store = db.get(m.Store, raw["id"])
        slug = ALIASES.get(raw["slug"], raw["slug"])
        if store and store.slug != slug:
            raise ValueError("The legacy store ID conflicts with another store slug.")
        if not store:
            # Stage images before creating the store with its final branding.
            draft = SimpleNamespace(id=s.StoreWrite.model_validate({
                **input_fields(s.StoreWrite, raw), "slug": slug,
            }).id)
            values = {**input_fields(s.StoreWrite, raw), "slug": slug}
            for key in ("logo", "banner"):
                if raw.get(key):
                    values[key] = imported_image(db, draft, actor, key, raw[key], assets)
            if demo:
                values["password"] = KNOWN_DEMO_PASSWORD
            store = stores.save_store(db, actor, s.StoreWrite.model_validate(values), demo=True)
            config = db.get(m.StoreSettings, store.id)
            if raw.get("deliveryAreas"):
                config.details = {**config.details, "deliveryAreas": raw["deliveryAreas"]}
            if raw.get("previousTheme") in s.Theme.__args__:
                store.details = {**store.details, "previousTheme": raw["previousTheme"]}
            if raw.get("createdAt"):
                store.created_at = parsed_time(raw["createdAt"])
            zones = raw.get("deliveryRules", [])
            for zone in zones:
                stores.edit_zone(db, store, None, s.Zone.model_validate(zone))
            counters["inserted"] += 1
            counters["locked"] += int(not demo)
        else:
            counters["skipped"] += 1
        db.flush()
        for item in [r for r in data.get("categories", []) if r["tenantId"] == store.id]:
            if db.get(m.Category, (store.id, item["id"])):
                counters["skipped"] += 1
                continue
            values = input_fields(s.CategoryWrite, item)
            values["image"] = imported_image(db, store, actor, "category", values.get("image"), assets)
            catalog.save_category(db, store, actor, s.CategoryWrite.model_validate(values), demo=True, archived=item.get("archived", False))
            counters["inserted"] += 1
        db.flush()
        for position, item in enumerate(r for r in data.get("products", []) if r["tenantId"] == store.id):
            if db.get(m.Product, (store.id, item["id"])):
                counters["skipped"] += 1
                continue
            values = input_fields(s.ProductWrite, item)
            values["variants"] = [input_fields(s.VariantWrite, variant) for variant in item["variants"]]
            if not any(not variant.get("archived") for variant in item["variants"]):
                values["customWeightMinGrams"] = None
            values["images"] = [imported_image(db, store, actor, "product", ref, assets)
                                for ref in (item.get("images") or ([item["image"]] if item.get("image") else []))]
            row = catalog.save_product(db, store, actor, s.ProductWrite.model_validate(values), demo=True)
            row.archived = item.get("archived", False)
            row.created_at = parsed_time(item["createdAt"]) if item.get("createdAt") else seed_time - timedelta(seconds=position)
            for variant in item["variants"]:
                db.get(m.Variant, (store.id, row.id, variant["id"])).archived = variant.get("archived", False)
            review = data.get("sampleReviews", {}).get(row.id)
            if review:
                db.add(m.CatalogSampleReview(tenant_id=store.id, id=row.id, rating=review["rating"], text=review["text"]))
            counters["inserted"] += 1
        db.flush()
        for item in [r for r in data.get("customers", []) if r["tenantId"] == store.id]:
            member = db.get(m.StoreUser, (store.id, item["id"]))
            if not member:
                member = db.scalar(select(m.StoreUser).where(
                    m.StoreUser.tenant_id == store.id, m.StoreUser.role == "customer",
                    (m.StoreUser.email == item["email"]) | (m.StoreUser.mobile == item["mobile"]),
                ))
            if member and member.role == "customer":
                counters["skipped"] += 1
                customer_ids[store.id, item["id"]] = member.id
                continue
            user_id = item["id"] if not db.get(m.User, item["id"]) else uid()
            profile = s.Profile.model_validate(input_fields(s.Profile, item))
            values = SimpleNamespace(**profile.model_dump(exclude={"addresses"}), password=KNOWN_DEMO_PASSWORD)
            user = customers.create_customer(db, store, values, id=user_id, locked=not demo)
            customer_ids[store.id, item["id"]] = user.id
            for address in profile.addresses:
                db.add(m.CustomerAddress(tenant_id=store.id, customer_id=user.id, id=address.id,
                                         details=address.model_dump(exclude={"id"})))
            counters["inserted"] += 1
            counters["locked"] += int(not demo)
        db.flush()
        for item in [r for r in data.get("orders", []) if r["tenantId"] == store.id]:
            if db.get(m.Order, (store.id, item["id"])):
                counters["skipped"] += 1
                continue
            insert_order(db, store, item, customer_ids[store.id, item["customerId"]])
            counters["inserted"] += 1
        for item in [r for r in data.get("coupons", []) if r["tenantId"] == store.id]:
            if not db.get(m.Coupon, (store.id, item["id"])):
                values = s.CouponWrite.model_validate(input_fields(s.CouponWrite, item))
                db.add(m.Coupon(tenant_id=store.id, id=item["id"], **values.model_dump()))
        for item in [r for r in data.get("stock", []) if r["tenantId"] == store.id]:
            if not db.get(m.InventoryTransaction, (store.id, item["id"])):
                detail = {key: item[key] for key in ("product", "pack", "reason") if key in item}
                db.add(m.InventoryTransaction(tenant_id=store.id, id=item["id"], previous=Decimal(str(item["from"])),
                                              current=Decimal(str(item["to"])), created_at=parsed_time(item["date"]), details=detail))
        for item in [r for r in data.get("reviews", []) if r["tenantId"] == store.id]:
            customer_id = customer_ids[store.id, item["customerId"]]
            existing = db.scalar(select(m.Review).where(m.Review.tenant_id == store.id, m.Review.product_id == item["productId"],
                                                        m.Review.customer_id == customer_id))
            if not existing:
                reviewer = db.get(m.User, customer_id)
                refs = [imported_image(db, store, reviewer, "review", ref, assets) for ref in item["images"]]
                db.add(m.Review(tenant_id=store.id, id=item["id"], product_id=item["productId"], customer_id=customer_id,
                                order_id=item["orderId"], rating=item["rating"], updated_at=parsed_time(item["updatedAt"]),
                                details={"authorName": item["authorName"], "text": item["text"],
                                         "images": [uploads.publish(db, store, reviewer, ref, "review") for ref in refs]}))
        for key, items in data.get("carts", {}).items():
            source = key.split("::", 1)
            if len(source) != 2 or source[0] != store.id:
                continue
            customer_id = customer_ids.get((store.id, source[1]))
            if not customer_id or not items or db.get(m.Cart, (store.id, customer_id)):
                continue
            db.add(m.Cart(tenant_id=store.id, id=customer_id))
            db.flush()
            for item in items:
                line = s.CartLine.model_validate(item)
                db.add(m.CartItem(tenant_id=store.id, cart_id=customer_id, product_id=line.productId,
                                  variant_id=line.variantId, loose=line.weightGrams is not None, count=line.quantity,
                                  grams=line.weightGrams))
        for key, items in data.get("wishlists", {}).items():
            source = key.split("::", 1)
            if len(source) != 2 or source[0] != store.id:
                continue
            customer_id = customer_ids.get((store.id, source[1]))
            for product_id in dict.fromkeys(items):
                if customer_id and not db.get(m.Wishlist, (store.id, customer_id, product_id)):
                    db.add(m.Wishlist(tenant_id=store.id, customer_id=customer_id, product_id=product_id))
        db.flush()
    return counters


def import_file(db, path: Path):
    if path.stat().st_size > 100 * 1024 * 1024:
        raise ValueError("The legacy export exceeds 100 MB.")
    raw = path.read_bytes()
    id = "legacy-" + digest(raw.decode("utf-8-sig"))
    if db.get(m.ImportRecord, id):
        return {"inserted": 0, "skipped": 0, "locked": 0}
    bundle = json.loads(raw.decode("utf-8-sig"))
    if bundle.get("format") != "onevisit-browser-export-v1":
        raise ValueError("Use a OneVisit browser export.")
    counts = apply_data(db, bundle["database"], assets=bundle.get("images", {}))
    db.add(m.ImportRecord(id=id))
    return counts

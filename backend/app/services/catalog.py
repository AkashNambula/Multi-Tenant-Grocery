from decimal import Decimal

from sqlalchemy import select

from .. import models as m
from ..repositories import fail, keyed, tenant_rows, uid
from .uploads import publish


def kilo(variant):
    return variant.unit == "Kg" and Decimal(variant.size) == 1


def pack_label(variant):
    return variant.size + " " + variant.unit


def stock_event(db, store, product, variant, old, new, reason):
    db.add(m.InventoryTransaction(tenant_id=store.id, id=uid(), product_id=product.id, variant_id=variant.id,
                                  previous=old, current=new, details={"product": product.name, "pack": pack_label(variant),
                                                                     "reason": reason}))


def save_category(db, store, actor, values, *, demo=False, archived=False):
    row = db.get(m.Category, (store.id, values.id))
    if row and row.archived:
        fail("This category is archived.", 409)
    duplicate = db.scalar(select(m.Category.id).where(m.Category.tenant_id == store.id,
                                                       m.Category.name == values.name, m.Category.id != values.id))
    if duplicate:
        fail("This category name already exists.", 409)
    image = values.image
    if not row or image != row.details.get("image", ""):
        image = publish(db, store, actor, image, "category", trusted_demo=demo)
    if not row:
        row = m.Category(tenant_id=store.id, id=values.id, details={})
        db.add(row)
    old = row.details.get("subcategories", [])
    row.name, row.active, row.sort, row.archived = values.name, values.active, values.sort, archived
    row.details = {"subcategories": values.subcategories, "image": image}
    for field in ["nameTe", "subcategoriesTe"]:
        if getattr(values, field) is not None:
            row.details[field] = getattr(values, field)
    if old and old != values.subcategories:
        for product in tenant_rows(db, m.Product, store, m.Product.category_id == row.id):
            subcategory = product.details.get("subcategory")
            if subcategory and subcategory not in values.subcategories:
                new = values.subcategories[old.index(subcategory)] if subcategory in old and len(old) == len(values.subcategories) else ""
                product.details = {**product.details, "subcategory": new}


def save_product(db, store, actor, values, *, create_only=False, demo=False):
    row = db.get(m.Product, (store.id, values.id))
    if row and (row.archived or create_only):
        fail("This product already exists or has been archived.", 409)
    category = keyed(db, m.Category, store, values.categoryId, "Category")
    if category.archived and not demo:
        fail("Choose a category from this store.")
    if values.subcategory and values.subcategory not in category.details.get("subcategories", []) and not demo:
        fail("Choose a subcategory from the selected category.")
    if db.scalar(select(m.Product.id).where(m.Product.tenant_id == store.id, m.Product.sku == values.sku, m.Product.id != values.id)):
        fail("Product code already exists in this store.", 409)
    existing = {v.id: v for v in tenant_rows(db, m.Variant, store, m.Variant.product_id == values.id)}
    if not row:
        row = m.Product(tenant_id=store.id, id=values.id)
        db.add(row)
    row.name, row.sku, row.brand, row.category_id = values.name, values.sku, values.brand, values.categoryId
    row.active, row.minimum, row.maximum, row.low = values.active, values.min, values.max, values.low
    row.details = values.model_dump(include={"description", "descriptionTe", "nameTe", "subcategory", "featured",
                                             "customWeightMinGrams"}, exclude_none=True)
    db.flush()
    for position, data in enumerate(values.variants):
        variant = existing.pop(data.id, None)
        inventory = db.get(m.Inventory, (store.id, row.id, data.id)) if variant else None
        stock = data.stock
        if inventory:
            if variant.archived:
                fail("This pack is archived. Add a new pack instead.", 409)
            original = values.originalStock.get(data.id)
            if original is None or stock == original:
                stock = inventory.stock
            elif original != inventory.stock:
                fail("Stock changed while you were editing. Reopen the product before adjusting stock.", 409)
            if kilo(variant) and not kilo(data):
                open_weight = db.scalar(select(m.OrderItem.order_id).join(m.Order, (m.Order.tenant_id == m.OrderItem.tenant_id)
                                        & (m.Order.id == m.OrderItem.order_id)).where(
                    m.OrderItem.tenant_id == store.id, m.OrderItem.product_id == row.id, m.OrderItem.variant_id == variant.id,
                    m.OrderItem.grams.is_not(None), m.Order.status.notin_(["Cancelled", "Delivered"])).limit(1))
                if stock % 1 or open_weight:
                    fail("Keep the 1 Kg pack while it has loose stock or open weight orders.")
        else:
            variant = m.Variant(tenant_id=store.id, product_id=row.id, id=data.id)
            db.add(variant)
        variant.size, variant.unit, variant.mrp, variant.price, variant.position = data.size, data.unit, data.mrp, data.price, position
        db.flush()
        if inventory:
            if stock != inventory.stock:
                stock_event(db, store, row, variant, inventory.stock, stock, "Product edited")
            inventory.stock = stock
            inventory.override = data.stockOverride
        else:
            db.add(m.Inventory(tenant_id=store.id, product_id=row.id, variant_id=variant.id, stock=stock, override=data.stockOverride))
            if stock and not demo:
                stock_event(db, store, row, variant, Decimal(0), stock, "Initial stock")
    for removed in existing.values():
        removed.archived = True
    existing_images = {img.position: img for img in tenant_rows(db, m.ProductImage, store, m.ProductImage.product_id == row.id)}
    authorized = {img.reference for img in existing_images.values()}
    for position, ref in enumerate(values.images):
        if ref not in authorized:
            ref = publish(db, store, actor, ref, "product", trusted_demo=demo)
        image = existing_images.pop(position, None)
        if image:
            image.reference = ref
        else:
            db.add(m.ProductImage(tenant_id=store.id, product_id=row.id, position=position, reference=ref))
    for image in existing_images.values():
        db.delete(image)
    return row


def find_pack(db, store, product_id, variant_id):
    product = db.get(m.Product, (store.id, product_id))
    variant = db.get(m.Variant, (store.id, product_id, variant_id))
    inventory = db.get(m.Inventory, (store.id, product_id, variant_id))
    if not product or not variant or not inventory:
        fail("This product or pack is no longer available.", 404)
    return product, variant, inventory


def update_stock(db, store, product_id, variant_id, values):
    product, variant, inventory = find_pack(db, store, product_id, variant_id)
    if product.archived or variant.archived:
        fail("This pack is unavailable.", 404)
    if hasattr(values, "status"):
        inventory.override = values.status
    else:
        if not kilo(variant) and values.stock % 1:
            fail("Enter a valid stock quantity.")
        if inventory.stock != values.stock:
            stock_event(db, store, product, variant, inventory.stock, values.stock, values.reason)
            inventory.stock = values.stock

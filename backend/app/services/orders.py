from decimal import Decimal
import json

from fastapi import HTTPException
from sqlalchemy import select

from .. import models as m, schemas as s
from ..auth import digest
from ..repositories import fail, keyed, location_key, rounded, shop_member, tenant_rows, uid
from . import email
from .catalog import find_pack, kilo, pack_label, stock_event
from .stores import taking_orders

STEPS = {
    "Order received": ("Packed", "Cancelled"),
    "Packed": ("Delivery partner assigned", "Cancelled"),
    "Delivery partner assigned": ("Out for Delivery", "Cancelled"),
    "Out for Delivery": ("Delivered", "Delivery failed"),
    "Delivery failed": ("Out for Delivery", "Cancelled"),
    "Delivered": (),
    "Cancelled": (),
}
CUSTOMER_CANCEL = {"Order received", "Packed", "Delivery partner assigned"}


def line_json(row):
    result = {"productId": row.product_id, "variantId": row.variant_id, "quantity": row.count}
    if row.grams is not None:
        result["weightGrams"] = row.grams
    return result


def cart_rows(db, store, customer_id):
    return tenant_rows(db, m.CartItem, store, m.CartItem.cart_id == customer_id,
                       order=(m.CartItem.created_at, m.CartItem.product_id, m.CartItem.variant_id))


def line_key(line):
    return line.productId, line.variantId, line.weightGrams is not None


def stock_used(count, grams):
    return Decimal(count) if grams is None else Decimal(grams) / 1000


def first_kilo_id(db, store, product):
    return next((v.id for v in tenant_rows(db, m.Variant, store, m.Variant.product_id == product.id,
                                          m.Variant.archived.is_(False), order=(m.Variant.position,)) if kilo(v)), None)


def validate_line(db, store, line, other=None):
    product, variant, inventory = find_pack(db, store, line.productId, line.variantId)
    category = keyed(db, m.Category, store, product.category_id, "Category")
    if variant.archived or product.archived or not product.active or category.archived or not category.active:
        fail("This product or pack is no longer available.", 409)
    remaining = (Decimal(0) if inventory.override == "Out of stock" else inventory.stock) - (other or Decimal(0))
    used = stock_used(line.quantity, line.weightGrams)
    if line.weightGrams is None:
        if line.quantity < product.minimum:
            fail(f"Minimum quantity is {product.minimum}.")
        if used > remaining:
            fail(f"Only {max(0, int(remaining))} in stock.", 409)
        if used + (other or 0) > product.maximum:
            fail(f"Maximum quantity is {product.maximum}.")
    else:
        minimum = product.details.get("customWeightMinGrams")
        if not minimum or first_kilo_id(db, store, product) != variant.id:
            fail("Custom weight is no longer available for this product.")
        if line.weightGrams < minimum:
            fail(f"Minimum custom weight is {minimum} g.")
        if used + (other or 0) > product.maximum:
            fail(f"Maximum custom weight is {product.maximum * 1000} g.")
        if used > remaining:
            fail(f"Only {max(0, int(remaining * 1000))} g in stock.", 409)
    return product, variant, inventory


def require_open(db, store):
    if not taking_orders(db, store):
        fail("This store is currently unavailable.", 409)


def add_line(db, store, customer_id, line, action_id=None):
    if action_id and db.get(m.CartAction, (store.id, customer_id, action_id)):
        return
    require_open(db, store)
    row = db.get(m.CartItem, (store.id, customer_id, *line_key(line)))
    other = db.get(m.CartItem, (store.id, customer_id, line.productId, line.variantId, line.weightGrams is None))
    other_used = stock_used(other.count, other.grams) if other else Decimal(0)
    if line.weightGrams is not None:
        validate_line(db, store, line, other_used)
    count = line.quantity + (row.count if row and line.weightGrams is None else 0)
    grams = line.weightGrams + row.grams if row and line.weightGrams is not None else line.weightGrams
    combined = line.model_copy(update={"quantity": count, "weightGrams": grams})
    validate_line(db, store, combined, other_used)
    if not row:
        if not db.get(m.Cart, (store.id, customer_id)):
            db.add(m.Cart(tenant_id=store.id, id=customer_id))
            db.flush()
        row = m.CartItem(tenant_id=store.id, cart_id=customer_id, product_id=line.productId,
                         variant_id=line.variantId, loose=line.weightGrams is not None)
        db.add(row)
    row.count, row.grams = count, grams
    if action_id:
        db.add(m.CartAction(tenant_id=store.id, customer_id=customer_id, id=action_id))
    db.flush()


def edit_cart(db, store, customer_id, values):
    row = db.get(m.CartItem, (store.id, customer_id, *line_key(values.original)))
    if not row:
        if not values.next:
            return
        fail("This item is no longer in your cart.", 409)
    if line_json(row) != values.original.model_dump(exclude_none=True):
        fail("Your cart changed. Refresh it before editing this item.", 409)
    db.delete(row)
    db.flush()
    if values.next:
        add_line(db, store, customer_id, values.next)


def get_order(db, store, order_id, customer_id=None):
    order = keyed(db, m.Order, store, order_id, "Order")
    if customer_id and customer_id != order.customer_id:
        fail("Order unavailable.", 404)
    return order


def reorder(db, store, customer_id, order_id):
    order = get_order(db, store, order_id, customer_id)
    items = tenant_rows(db, m.OrderItem, store, m.OrderItem.order_id == order.id, order=(m.OrderItem.position,))
    skipped = []
    for item in items:
        try:
            add_line(db, store, customer_id, s.CartLine.model_validate(line_json(item)))
        except HTTPException as error:
            skipped.append(f"{item.details['name']} ({item.details['pack']}): {error.detail}")
    return {"skipped": skipped, "error": "No items from this order could be added." if len(skipped) == len(items) else ""}


def find_zone(db, store, location):
    if not location:
        return
    return db.scalar(select(m.Zone).where(m.Zone.tenant_id == store.id, m.Zone.active.is_(True),
                                         m.Zone.location_key == location_key(location)))


def coupon_discount(db, store, code, merchandise):
    member = shop_member(db, store)
    if not member or "coupons" not in member.modules:
        fail("Coupons are unavailable at this store.")
    row = db.scalar(select(m.Coupon).where(m.Coupon.tenant_id == store.id, m.Coupon.active.is_(True),
                                          m.Coupon.code == code.strip().upper()))
    if not row:
        fail("This coupon code is invalid or inactive.")
    discount = row.value * merchandise / 100 if row.kind == "percentage" else row.value
    amount = rounded(min(merchandise, discount))
    if amount <= 0:
        fail("This coupon does not reduce your current total.")
    return {"code": row.code, "name": row.name, "amount": amount}


def quote(db, store, customer_id, location, code=None, *, checkout=False):
    lines = cart_rows(db, store, customer_id)
    items = []
    resolved = []
    for row in lines:
        line = s.CartLine.model_validate(line_json(row))
        if checkout:
            other = next((r for r in lines if r.product_id == row.product_id and r.variant_id == row.variant_id and r.loose != row.loose), None)
            product, variant, inventory = validate_line(db, store, line, stock_used(other.count, other.grams) if other else None)
        else:
            product, variant, inventory = find_pack(db, store, line.productId, line.variantId)
        weight = line.weightGrams
        used = stock_used(line.quantity, weight)
        item = {**line_json(row), "name": product.name, "nameTe": product.details.get("nameTe"),
                "pack": pack_label(variant) if weight is None else f"{weight // 1000} Kg" if weight % 1000 == 0 else f"{weight} g",
                "mrp": variant.mrp if weight is None else rounded(variant.mrp * used),
                "price": variant.price if weight is None else rounded(variant.price * used)}
        items.append(item)
        resolved.append((row, product, variant, inventory, used))
    subtotal = sum((item["quantity"] * item["mrp"] for item in items), Decimal(0))
    merchandise = sum((item["quantity"] * item["price"] for item in items), Decimal(0))
    zone = find_zone(db, store, location)
    config = db.get(m.StoreSettings, store.id)
    delivery = Decimal(0) if not items or merchandise >= config.free_above else zone.delivery if zone else config.delivery
    coupon = coupon_discount(db, store, code, merchandise) if code else None
    totals = {"items": items, "subtotal": subtotal, "merchandise": merchandise, "discount": subtotal - merchandise,
              "delivery": delivery, "total": merchandise + delivery, "minimum": zone.minimum if zone else config.minimum,
              "eligible": zone is not None, "coupon": coupon}
    return totals, resolved


def place_order(db, store, actor, details, tasks):
    customer_id = actor.id
    signature = digest(json.dumps(details.model_dump(mode="json", exclude={"requestId"}), sort_keys=True))
    previous = db.scalar(select(m.Order).where(m.Order.tenant_id == store.id, m.Order.customer_id == customer_id,
                                               m.Order.request_key == details.requestId))
    if previous:
        if previous.request_digest != signature:
            fail("This checkout reference was already used with different details.", 409)
        return previous.id
    require_open(db, store)
    if not db.scalar(select(m.Zone.id).where(m.Zone.tenant_id == store.id, m.Zone.active.is_(True)).limit(1)):
        fail("Delivery is unavailable. This store has no active delivery zones.", 409)
    if not find_zone(db, store, details.address):
        fail("This store does not deliver to this area, city and PIN.")
    totals, resolved = quote(db, store, customer_id, details.address, details.couponCode, checkout=True)
    if not resolved:
        fail("Your cart is empty.", 409)
    if totals["merchandise"] < totals["minimum"]:
        fail("Your basket is below the minimum order amount.")
    coupon = totals["coupon"]
    total = totals["total"] - (coupon["amount"] if coupon else 0)
    snapshot = details.model_dump(exclude={"requestId", "saveAddress", "couponCode"})
    if coupon:
        snapshot["coupon"] = {**coupon, "amount": float(coupon["amount"])}
    order = m.Order(tenant_id=store.id, id="DB-" + uid().upper(), customer_id=customer_id,
                    request_key=details.requestId, request_digest=signature, status="Order received",
                    subtotal=totals["subtotal"], discount=totals["discount"], delivery=totals["delivery"], total=total,
                    details=snapshot)
    db.add(order)
    db.flush()
    db.add(m.Payment(tenant_id=store.id, id=order.id, amount=total))
    db.add(m.OrderStatusHistory(id=uid(), tenant_id=store.id, order_id=order.id, actor_id=customer_id,
                                status=order.status))
    for position, ((row, product, variant, inventory, used), item) in enumerate(zip(resolved, totals["items"], strict=True)):
        remaining = inventory.stock - used
        stock_event(db, store, product, variant, inventory.stock, remaining, "Order " + order.id)
        inventory.stock = remaining
        db.add(m.OrderItem(tenant_id=store.id, order_id=order.id, position=position, product_id=product.id,
                           variant_id=variant.id, count=row.count, grams=row.grams, mrp=item["mrp"], price=item["price"],
                           details={key: item[key] for key in ("name", "nameTe", "pack")}))
        db.delete(row)
    if details.saveAddress and not db.get(m.CustomerAddress, (store.id, customer_id, details.address.id)):
        if len(tenant_rows(db, m.CustomerAddress, store, m.CustomerAddress.customer_id == customer_id)) >= 50:
            fail("You have reached the saved address limit.")
        db.add(m.CustomerAddress(tenant_id=store.id, customer_id=customer_id, id=details.address.id,
                                 details=details.address.model_dump(exclude={"id"})))
    email.notify_order(tasks, db, store, order, created=True)
    return order.id


def transition(db, store, actor, order_id, status, tasks, *, customer=False):
    order = get_order(db, store, order_id, actor.id if customer else None)
    if order.status == status:
        return
    if customer and (status != "Cancelled" or order.status not in CUSTOMER_CANCEL):
        fail("This order can no longer be cancelled online.", 409)
    if status not in STEPS[order.status]:
        fail("This order cannot move to that status.", 409)
    payment = db.get(m.Payment, (store.id, order.id))
    if status == "Cancelled":
        for row in tenant_rows(db, m.OrderItem, store, m.OrderItem.order_id == order.id, order=(m.OrderItem.position,)):
            product, variant, inventory = find_pack(db, store, row.product_id, row.variant_id)
            updated = inventory.stock + stock_used(row.count, row.grams)
            stock_event(db, store, product, variant, inventory.stock, updated, "Cancelled order " + order.id)
            inventory.stock = updated
        payment.status = "Cancelled"
    elif status == "Delivered":
        payment.status = "Paid"
    order.status = status
    db.add(m.OrderStatusHistory(id=uid(), tenant_id=store.id, order_id=order.id, actor_id=actor.id, status=status))
    email.notify_order(tasks, db, store, order)

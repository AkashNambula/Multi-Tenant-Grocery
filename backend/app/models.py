from sqlalchemy import (
    JSON, Boolean, CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index,
    Integer, Numeric, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import mapped_column
from sqlalchemy.dialects.mysql import DATETIME

Timestamp = DateTime().with_variant(DATETIME(fsp=6), "mysql")

from .database import Base, utcnow


def identifier(*args, **kwargs):
    return mapped_column(String(80), *args, **kwargs)


def money(**kwargs):
    return mapped_column(Numeric(16, 2), nullable=False, **kwargs)


def quantity(**kwargs):
    return mapped_column(Numeric(15, 3), nullable=False, **kwargs)


def document(**kwargs):
    return mapped_column(JSON, nullable=False, default=dict, **kwargs)


def string(size=200, **kwargs):
    return mapped_column(String(size), nullable=False, **kwargs)


def tenant_fk(table, *keys):
    return ForeignKeyConstraint(["tenant_id", *keys], [f"{table}.tenant_id", f"{table}.id"])


class Created:
    created_at = mapped_column(Timestamp, default=utcnow, nullable=False)


class Timestamped(Created):
    updated_at = mapped_column(Timestamp, default=utcnow, onupdate=utcnow, nullable=False)


class TenantRow:
    tenant_id = identifier(ForeignKey("stores.id"), primary_key=True, sort_order=-100)


class Entity(TenantRow, Timestamped):
    id = identifier(primary_key=True)


class Role(Base):
    __tablename__ = "roles"
    id = mapped_column(String(20), primary_key=True)


class Store(Timestamped, Base):
    __tablename__ = "stores"
    id = identifier(primary_key=True)
    slug = string(63, unique=True)
    name = string()
    active = mapped_column(Boolean, nullable=False, default=True, index=True)
    details = document()


class StoreSettings(TenantRow, Timestamped, Base):
    __tablename__ = "store_settings"
    delivery = money(default=0)
    minimum = money(default=0)
    free_above = money(default=499)
    availability = string(12, default="automatic")
    details = document()


class BusinessHours(TenantRow, Timestamped, Base):
    __tablename__ = "store_business_hours"
    weekday = mapped_column(Integer, primary_key=True)
    opens = mapped_column(Integer, nullable=False)
    closes = mapped_column(Integer, nullable=False)
    __table_args__ = (CheckConstraint("weekday BETWEEN 0 AND 6 AND opens BETWEEN 0 AND 1439 AND closes BETWEEN 0 AND 1439 AND opens <> closes", name="ck_business_hours"),)


class Zone(Entity, Base):
    __tablename__ = "delivery_zones"
    location_key = string(500)
    area = string()
    city = string()
    pin = string(6)
    delivery = money()
    minimum = money()
    active = mapped_column(Boolean, nullable=False, default=True)
    __table_args__ = (UniqueConstraint("tenant_id", "location_key", name="uq_zone_location"),)


class User(Timestamped, Base):
    __tablename__ = "users"
    id = identifier(primary_key=True)
    role = mapped_column(ForeignKey("roles.id"), nullable=False)
    username = mapped_column(String(120), unique=True)
    password_hash = mapped_column(String(255))
    name = string()
    email = string(254, default="")
    mobile = string(30, default="")
    email_verified = mapped_column(Boolean)


class StoreUser(TenantRow, Timestamped, Base):
    __tablename__ = "store_users"
    id = identifier(ForeignKey("users.id"), primary_key=True)
    role = mapped_column(ForeignKey("roles.id"), nullable=False)
    email = mapped_column(String(254))
    mobile = mapped_column(String(30))
    active = mapped_column(Boolean, nullable=False, default=True)
    modules = document()
    __table_args__ = (
        UniqueConstraint("tenant_id", "email", name="uq_store_user_email"),
        UniqueConstraint("tenant_id", "mobile", name="uq_store_user_mobile"),
        Index("ix_store_user_role", "tenant_id", "role"),
    )


class PlatformSettings(Timestamped, Base):
    __tablename__ = "platform_settings"
    id = mapped_column(Integer, primary_key=True)
    name = string(default="DailyBasket")
    email = string(254, default="")


class AuthSession(Created, Base):
    __tablename__ = "auth_sessions"
    id = identifier(primary_key=True)
    user_id = identifier(ForeignKey("users.id"), nullable=False, index=True)
    tenant_id = identifier(ForeignKey("stores.id"), nullable=True)
    expires_at = mapped_column(Timestamp, nullable=False)
    revoked_at = mapped_column(Timestamp)
    remember = mapped_column(Boolean, nullable=False, default=False)


class RefreshToken(Created, Base):
    __tablename__ = "refresh_tokens"
    digest = mapped_column(String(64), primary_key=True)
    session_id = identifier(ForeignKey("auth_sessions.id"), nullable=False, index=True)
    used_at = mapped_column(Timestamp)


class EmailChallenge(Base):
    __tablename__ = "email_challenges"
    key = mapped_column(String(64), primary_key=True)
    nonce = mapped_column(String(64), nullable=False)
    code_digest = mapped_column(String(64), nullable=False)
    user_id = identifier(ForeignKey("users.id"))
    requested_at = mapped_column(Timestamp, nullable=False)
    expires_at = mapped_column(Timestamp, nullable=False, index=True)
    attempts = mapped_column(Integer, nullable=False)
    delivered = mapped_column(Boolean, nullable=False)
    used = mapped_column(Boolean, nullable=False)
    reset_digest = mapped_column(String(64))


class EmailRateLimit(Base):
    __tablename__ = "email_rate_limits"
    key = mapped_column(String(64), primary_key=True)
    expires_at = mapped_column(Timestamp, nullable=False, index=True)
    count = mapped_column(Integer, nullable=False)


class Category(Entity, Base):
    __tablename__ = "categories"
    name = string()
    active = mapped_column(Boolean, nullable=False, default=True)
    archived = mapped_column(Boolean, nullable=False, default=False)
    sort = mapped_column(Integer, nullable=False, default=0)
    details = document()
    __table_args__ = (UniqueConstraint("tenant_id", "name", name="uq_category_name"),)


class Product(Entity, Base):
    __tablename__ = "products"
    category_id = identifier(nullable=False)
    name = string()
    sku = string(120)
    brand = string()
    active = mapped_column(Boolean, nullable=False, default=True)
    archived = mapped_column(Boolean, nullable=False, default=False)
    minimum = mapped_column(Integer, nullable=False)
    maximum = mapped_column(Integer, nullable=False)
    low = mapped_column(Integer, nullable=False)
    details = document()
    __table_args__ = (tenant_fk("categories", "category_id"), UniqueConstraint("tenant_id", "sku", name="uq_product_sku"))


class Variant(TenantRow, Timestamped, Base):
    __tablename__ = "product_variants"
    product_id = identifier(primary_key=True)
    id = identifier(primary_key=True)
    size = string(32)
    unit = string(20)
    mrp = money()
    price = money()
    position = mapped_column(Integer, nullable=False)
    archived = mapped_column(Boolean, nullable=False, default=False)
    __table_args__ = (tenant_fk("products", "product_id"), CheckConstraint("price >= 0 AND price <= mrp", name="ck_variant_price"))


def variant_fk():
    return ForeignKeyConstraint(["tenant_id", "product_id", "variant_id"],
                                ["product_variants.tenant_id", "product_variants.product_id", "product_variants.id"])


class Inventory(TenantRow, Timestamped, Base):
    __tablename__ = "inventory"
    product_id = identifier(primary_key=True)
    variant_id = identifier(primary_key=True)
    stock = quantity()
    override = mapped_column(String(24))
    __table_args__ = (variant_fk(), CheckConstraint("stock >= 0", name="ck_inventory_stock"))


class InventoryTransaction(Entity, Base):
    __tablename__ = "inventory_transactions"
    product_id = identifier()
    variant_id = identifier()
    previous = quantity()
    current = quantity()
    details = document()
    __table_args__ = (variant_fk(), Index("ix_stock_history", "tenant_id", "created_at"))


class ProductImage(TenantRow, Created, Base):
    __tablename__ = "product_images"
    product_id = identifier(primary_key=True)
    position = mapped_column(Integer, primary_key=True)
    reference = string(400)
    __table_args__ = (tenant_fk("products", "product_id"),)


class Upload(Timestamped, Base):
    __tablename__ = "uploads"
    tenant_id = identifier(primary_key=True)
    id = identifier(primary_key=True)
    filename = string(120)
    purpose = string(20)
    owner_id = identifier(ForeignKey("users.id"), nullable=False)
    published = mapped_column(Boolean, nullable=False, default=False)


class CustomerAddress(TenantRow, Timestamped, Base):
    __tablename__ = "customer_addresses"
    customer_id = identifier(primary_key=True)
    id = identifier(primary_key=True)
    details = document()
    __table_args__ = (tenant_fk("store_users", "customer_id"),)


class Cart(TenantRow, Timestamped, Base):
    __tablename__ = "carts"
    id = identifier(primary_key=True)
    __table_args__ = (tenant_fk("store_users", "id"),)


class CartItem(TenantRow, Timestamped, Base):
    __tablename__ = "cart_items"
    cart_id = identifier(primary_key=True)
    product_id = identifier(primary_key=True)
    variant_id = identifier(primary_key=True)
    loose = mapped_column(Boolean, primary_key=True)
    count = mapped_column(Integer, nullable=False)
    grams = mapped_column(Integer)
    __table_args__ = (tenant_fk("carts", "cart_id"), variant_fk(),
                      CheckConstraint("count > 0 AND ((loose = 0 AND grams IS NULL) OR (loose = 1 AND count = 1 AND grams > 0))", name="ck_cart_quantity"))


class Order(Entity, Base):
    __tablename__ = "orders"
    customer_id = identifier(nullable=False)
    request_key = identifier()
    request_digest = mapped_column(String(64))
    status = string(40)
    subtotal = money()
    discount = money()
    delivery = money()
    total = money()
    details = document()
    __table_args__ = (tenant_fk("store_users", "customer_id"),
                      UniqueConstraint("tenant_id", "customer_id", "request_key", name="uq_checkout_request"),
                      Index("ix_order_status_date", "tenant_id", "status", "created_at"),
                      CheckConstraint("subtotal >= 0 AND discount >= 0 AND delivery >= 0 AND total >= 0", name="ck_order_money"))


class OrderItem(TenantRow, Created, Base):
    __tablename__ = "order_items"
    order_id = identifier(primary_key=True)
    position = mapped_column(Integer, primary_key=True)
    product_id = identifier(nullable=False)
    variant_id = identifier(nullable=False)
    count = mapped_column(Integer, nullable=False)
    grams = mapped_column(Integer)
    mrp = money()
    price = money()
    details = document()
    __table_args__ = (tenant_fk("orders", "order_id"), variant_fk())


class OrderStatusHistory(Entity, Base):
    __tablename__ = "order_status_history"
    order_id = identifier(nullable=False)
    actor_id = identifier(ForeignKey("users.id"))
    status = string(40)
    __table_args__ = (tenant_fk("orders", "order_id"),)


class Payment(TenantRow, Timestamped, Base):
    __tablename__ = "payments"
    id = identifier(primary_key=True)
    amount = money()
    method = string(20, default="COD")
    status = string(20, default="Unpaid")
    __table_args__ = (tenant_fk("orders", "id"), CheckConstraint("method = 'COD'", name="ck_payment_cod"))


class Coupon(Entity, Base):
    __tablename__ = "coupons"
    code = string(32)
    name = string(80)
    kind = string(12)
    value = money()
    active = mapped_column(Boolean, nullable=False)
    __table_args__ = (UniqueConstraint("tenant_id", "code", name="uq_coupon_code"),)


class Review(Entity, Base):
    __tablename__ = "product_reviews"
    product_id = identifier(nullable=False)
    customer_id = identifier(nullable=False)
    order_id = identifier(nullable=False)
    rating = mapped_column(Integer, nullable=False)
    details = document()
    __table_args__ = (tenant_fk("products", "product_id"), tenant_fk("orders", "order_id"),
                      tenant_fk("store_users", "customer_id"),
                      UniqueConstraint("tenant_id", "product_id", "customer_id", name="uq_product_customer_review"),
                      CheckConstraint("rating BETWEEN 1 AND 5", name="ck_review_rating"))


class CatalogSampleReview(TenantRow, Created, Base):
    __tablename__ = "catalog_sample_reviews"
    id = identifier(primary_key=True)
    rating = mapped_column(Integer, nullable=False)
    text = mapped_column(Text, nullable=False)
    __table_args__ = (tenant_fk("products", "id"),)


class Wishlist(TenantRow, Created, Base):
    __tablename__ = "wishlist_items"
    customer_id = identifier(primary_key=True)
    product_id = identifier(primary_key=True)
    __table_args__ = (tenant_fk("products", "product_id"), tenant_fk("store_users", "customer_id"))


class GuestWishlist(TenantRow, Created, Base):
    __tablename__ = "guest_wishlist_items"
    guest_id = identifier(primary_key=True)
    product_id = identifier(primary_key=True)
    __table_args__ = (tenant_fk("products", "product_id"),)


class CartAction(TenantRow, Created, Base):
    __tablename__ = "cart_actions"
    customer_id = identifier(primary_key=True)
    id = identifier(primary_key=True)
    __table_args__ = (tenant_fk("store_users", "customer_id"),)


class AuditLog(Created, Base):
    __tablename__ = "audit_logs"
    id = identifier(primary_key=True)
    tenant_id = identifier(ForeignKey("stores.id"), index=True)
    actor_id = identifier(ForeignKey("users.id"))
    action = string(80)
    target = string(100)
    details = document()


class ImportRecord(Created, Base):
    __tablename__ = "import_records"
    id = identifier(primary_key=True)


class StoreRequest(Created, Base):
    __tablename__ = "store_requests"
    id = identifier(primary_key=True)
    contact_key = string(64, unique=True)
    owner = string()
    store_name = string()
    email = string(254)
    phone = string(10)
    location = string()
    message = mapped_column(Text, nullable=False)
    status = string(12, index=True)
    reason = mapped_column(Text)
    store_id = identifier(ForeignKey("stores.id"), unique=True)
    reviewed_by = identifier(ForeignKey("users.id"))
    reviewed_at = mapped_column(Timestamp)


class ShopInvitation(Base):
    __tablename__ = "shop_invitations"
    user_id = identifier(primary_key=True)
    tenant_id = identifier(nullable=False)
    email = string(254)
    digest = string(64, unique=True)
    expires_at = mapped_column(Timestamp, nullable=False)
    used_at = mapped_column(Timestamp)
    __table_args__ = (tenant_fk("store_users", "user_id"),)

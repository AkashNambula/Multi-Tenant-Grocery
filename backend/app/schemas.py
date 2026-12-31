import re
from decimal import Decimal
from typing import Annotated, Literal

from email_validator import validate_email
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator


def email_address(value):
    return validate_email(value, check_deliverability=False, test_environment=True).normalized.lower()


def contact_email(value):
    return email_address(value) if value else ""


Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]
Long = Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]
Id = Annotated[str, StringConstraints(pattern=r"^[a-zA-Z0-9_-]{1,80}$")]
Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=254), AfterValidator(email_address)]
OptionalEmail = Annotated[str, StringConstraints(strip_whitespace=True, max_length=254), AfterValidator(contact_email)]
Mobile = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{10}$")]
Pin = Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^\d{6}$")]
Password = Annotated[str, StringConstraints(min_length=8, max_length=128)]
Secret = Annotated[str, StringConstraints(min_length=1, max_length=128)]
Amount = Annotated[Decimal, Field(ge=0, le=1_000_000, decimal_places=2)]
Stock = Annotated[Decimal, Field(ge=0, le=1_000_000, decimal_places=3)]
PackCount = Annotated[int, Field(ge=1, le=10_000)]
Reference = Annotated[str, StringConstraints(max_length=400)]
Role = Literal["super-admin", "shop-admin", "customer"]
Module = Literal["dashboard", "products", "categories", "inventory", "orders", "customers",
                 "coupons", "banners", "reports", "settings"]
Theme = Literal["espresso", "forest", "navy", "terracotta", "olive", "slate", "plum",
                "teal", "cocoa", "charcoal", "indigo", "bronze"]
Availability = Literal["automatic", "open", "closed"]
Unit = Literal["Kg", "Gram", "Litre", "Millilitre", "Piece", "Packet", "Bottle", "Box", "Dozen"]
StockStatus = Literal["In stock", "Low stock", "Out of stock"]
Status = Literal["Order received", "Packed", "Delivery partner assigned", "Out for Delivery",
                 "Delivered", "Delivery failed", "Cancelled"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class Scope(Input):
    role: Role
    slug: str | None = Field(default=None, max_length=63)

    @model_validator(mode="after")
    def validate_role_scope(self):
        if (self.role == "super-admin" and self.slug) or (self.role == "customer" and not self.slug):
            raise ValueError("Choose the correct store for this account.")
        return self


class Login(Scope):
    identifier: Text
    password: Secret
    remember: bool = False


class Registration(Input):
    name: Text
    mobile: Mobile
    email: Email
    password: Password


OtpCode = Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class OtpRequest(Scope):
    email: Email
    purpose: Literal["password-reset"] = "password-reset"


class OtpVerify(OtpRequest):
    code: OtpCode


class PasswordReset(Scope):
    email: Email
    token: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]
    password: Password
    confirm: Password

    @model_validator(mode="after")
    def matching_passwords(self):
        if self.password != self.confirm:
            raise ValueError("Passwords must match.")
        return self


class PasswordChange(Input):
    current: Secret
    next: Password


class Location(Input):
    area: Text
    city: Text
    pin: Pin


class Zone(Location):
    delivery: Amount
    minimum: Amount
    active: bool = True


class ZoneEdit(Input):
    original: str | None = Field(default=None, max_length=500)
    values: Zone | None = None


class Address(Location):
    id: Id
    house: Text
    street: Text
    landmark: Short = ""
    state: Text


class Profile(Input):
    name: Text
    mobile: Mobile
    email: OptionalEmail
    addresses: list[Address] = Field(max_length=50)

    @model_validator(mode="after")
    def unique_addresses(self):
        if len({a.id for a in self.addresses}) != len(self.addresses):
            raise ValueError("Address IDs must be unique.")
        return self


class SettingsEdit(Input):
    name: Text | None = None
    nameTe: Short | None = None
    mobile: Mobile | None = None
    email: OptionalEmail | None = None
    whatsapp: Annotated[str, StringConstraints(pattern=r"^(?:\d{10})?$")] | None = None
    address: Long | None = None
    logo: Reference | None = None
    banner: Reference | None = None
    delivery: Amount | None = None
    minimum: Amount | None = None
    freeAbove: Amount | None = None
    hours: Short | None = None
    available: bool | None = None
    availability: Availability | None = None


class StoreWrite(SettingsEdit):
    id: Id
    slug: Annotated[str, StringConstraints(pattern=r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")]
    name: Text
    owner: Text
    username: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[A-Za-z0-9._@+-]{1,120}$")]
    active: bool = True
    adminEnabled: bool = True
    adminModules: list[Module] | None = None
    theme: Theme | None = None
    password: Password | None = None
    adminEmail: OptionalEmail | None = None


class ThemeEdit(Input):
    expected: Theme
    next: Theme | Literal["undo"]


class Activation(Input):
    active: bool


class PlatformProfile(Input):
    name: Text
    email: OptionalEmail


class RecoveryEmail(Input):
    email: Email


class CategoryWrite(Input):
    id: Id
    name: Text
    nameTe: Short | None = None
    subcategories: list[Text] = Field(max_length=100)
    subcategoriesTe: list[Short] | None = Field(default=None, max_length=100)
    active: bool
    sort: int = Field(ge=0, le=1_000_000)
    image: Reference = ""


class VariantWrite(Input):
    id: Id
    size: Annotated[str, StringConstraints(pattern=r"^\d+(?:\.\d+)?$", max_length=32)]
    unit: Unit
    mrp: Amount
    price: Amount
    stock: Stock
    stockOverride: StockStatus | None = None

    @model_validator(mode="after")
    def validate_pack(self):
        size = Decimal(self.size)
        if size <= 0 or (self.unit not in {"Kg", "Gram", "Litre", "Millilitre"} and size % 1):
            raise ValueError("Enter a valid positive pack size.")
        if self.price > self.mrp:
            raise ValueError("Selling price cannot exceed MRP.")
        if not (size == 1 and self.unit == "Kg") and self.stock % 1:
            raise ValueError("Use whole packs, or up to three decimal places for a 1 Kg pack.")
        return self


class ProductWrite(Input):
    id: Id
    name: Text
    nameTe: Short | None = None
    description: Long = ""
    descriptionTe: Long | None = None
    brand: Text
    sku: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    categoryId: Id
    subcategory: Short = ""
    images: list[Reference] = Field(default_factory=list, max_length=8)
    min: PackCount
    max: PackCount
    low: int = Field(ge=0, le=1_000_000)
    active: bool
    featured: bool = False
    customWeightMinGrams: int | None = Field(default=None, ge=100, le=10_000_000)
    variants: list[VariantWrite] = Field(min_length=1, max_length=100)
    originalStock: dict[Id, Stock] = Field(default_factory=dict, max_length=100)

    @model_validator(mode="after")
    def validate_product(self):
        if self.max < self.min:
            raise ValueError("Maximum purchase quantity must be at least the minimum.")
        if self.customWeightMinGrams is not None and (
            self.customWeightMinGrams > self.max * 1000 or
            not any(Decimal(v.size) == 1 and v.unit == "Kg" for v in self.variants)
        ):
            raise ValueError("Custom weight requires a 1 Kg pack and a valid minimum.")
        if len({v.id for v in self.variants}) != len(self.variants):
            raise ValueError("Pack IDs must be unique.")
        return self


class ProductImport(Input):
    products: list[ProductWrite] = Field(min_length=1, max_length=1000)


class StockAdjust(Input):
    stock: Stock
    reason: Text


class StockOverride(Input):
    status: StockStatus | None = None


class CartLine(Input):
    productId: Id
    variantId: Id
    quantity: PackCount
    weightGrams: int | None = Field(default=None, ge=100, le=10_000_000)

    @model_validator(mode="after")
    def validate_weight_quantity(self):
        if self.weightGrams is not None and self.quantity != 1:
            raise ValueError("A custom-weight line must have quantity one.")
        return self


class CartAdd(Input):
    line: CartLine
    actionId: Id


class CartEdit(Input):
    original: CartLine
    next: CartLine | None = None


class CheckoutDetails(Input):
    name: Text
    mobile: Mobile
    address: Address
    instructions: Long = ""
    notes: Long = ""
    saveAddress: bool = False
    couponCode: Short | None = None


class CheckoutQuote(Input):
    location: Location | None = None
    couponCode: Short | None = None


class Checkout(CheckoutDetails):
    requestId: Id


class OrderTransition(Input):
    status: Status


class CouponWrite(Input):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    code: Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,31}$")]
    kind: Literal["percentage", "fixed"]
    value: Amount
    active: bool

    @model_validator(mode="after")
    def validate_value(self):
        if not self.value or (self.kind == "percentage" and self.value > 100):
            raise ValueError("Enter a positive discount, up to 100% for a percentage coupon.")
        return self


class ReviewWrite(Input):
    orderId: Id
    rating: int = Field(ge=1, le=5)
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
    images: list[Reference] = Field(max_length=3)


class WishlistWrite(Input):
    saved: bool


class StoreApplication(Input):
    owner: Text
    storeName: Text
    email: Email
    phone: Mobile
    location: Text
    message: Long = ""


class StoreDecision(Input):
    status: Literal["approved", "rejected"]
    reason: Text
    slug: str | None = Field(default=None, max_length=63)
    username: str | None = Field(default=None, max_length=120)


class InvitationPassword(Input):
    token: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]
    password: Password
    confirm: Password

    @model_validator(mode="after")
    def check_passwords(self):
        if self.password != self.confirm:
            raise ValueError("Passwords must match.")
        return self

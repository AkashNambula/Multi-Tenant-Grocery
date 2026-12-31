"""Synthetic demo data. This router does not open a database session."""
from fastapi import APIRouter

router = APIRouter(prefix="/demo", tags=["Read-only demo"])

# Categories and products use fictional prices and stock with existing catalog photography.
GROUPS = [
    ("staples", "Rice, Atta & Dal", [
        ("rice", "Basmati rice", "1 kg", 149, 36, "grains-0"),
        ("dal", "Toor dal", "500 g", 99, 18, "grains-2"),
    ]),
    ("produce", "Fruits & Vegetables", [
        ("apples", "Seasonal apples", "1 kg", 149, 22, "produce-1"),
        ("tomatoes", "Fresh tomatoes", "500 g", 32, 30, "produce-2"),
    ]),
    ("dairy", "Dairy & Breakfast", [
        ("milk", "Fresh toned milk", "500 ml", 34, 14, "dairy-0"),
        ("paneer", "Fresh paneer", "200 g", 105, 8, "dairy-2"),
    ]),
    ("oils", "Oil & Ghee", [
        ("oil", "Sunflower oil", "1 L", 159, 24, "oils-0"),
        ("ghee", "Cow ghee", "500 ml", 325, 8, "oils-1"),
    ]),
    ("snacks", "Snacks & Biscuits", [
        ("chips", "Salted potato chips", "100 g", 42, 19, "snacks-0"),
        ("biscuits", "Marie biscuits", "200 g", 39, 25, "snacks-1"),
    ]),
    ("spices", "Spices & Masalas", [
        ("turmeric", "Turmeric powder", "100 g", 48, 16, "spices-0"),
        ("masala", "Garam masala", "50 g", 64, 5, "spices-1"),
    ]),
    ("drinks", "Beverages", [
        ("tea", "Breakfast tea", "250 g", 129, 4, "drinks-2"),
        ("juice", "Mango juice", "1 L", 82, 20, "drinks-0"),
    ]),
    ("care", "Personal Care", [
        ("toothpaste", "Herbal toothpaste", "100 g", 72, 17, "care-2"),
        ("handwash", "Hand wash", "250 ml", 94, 13, "care-3"),
    ]),
    ("household", "Household Essentials", [
        ("towels", "Paper towels", "2 rolls", 115, 10, "home-3"),
        ("bags", "Garbage bags", "15 bags", 82, 0, "home-4"),
    ]),
    ("flour", "Wheat & Flour", [
        ("atta", "Stoneground wheat flour", "1 kg", 65, 28, "flour-0"),
        ("besan", "Besan", "500 g", 63, 11, "flour-1"),
    ]),
    ("bath", "Shampoos & Soaps", [
        ("shampoo", "Aloe shampoo", "180 ml", 125, 12, "bath-0"),
        ("soap", "Sandalwood soap", "100 g", 52, 21, "bath-1"),
    ]),
    ("cleaning", "Cleaning Products", [
        ("glass", "Glass cleaner", "500 ml", 112, 12, "cleaning-0"),
        ("degreaser", "Kitchen degreaser", "500 ml", 142, 3, "cleaning-2"),
    ]),
]
CATEGORIES = [
    {"id": category, "name": name, "image": f"/demo-products/{items[0][-1]}.webp"}
    for category, name, items in GROUPS
]
PRODUCTS = [
    {"id": f"demo-{key}", "name": name, "category": category, "pack": pack, "price": price,
     "stock": stock, "image": f"/demo-products/{image}.webp"}
    for category, _, items in GROUPS
    for key, name, pack, price, stock, image in items
]
CUSTOMERS = [{"id": "demo-c1", "name": "Sample Customer A"}, {"id": "demo-c2", "name": "Sample Customer B"}]
ORDERS = [
    {"id": "DEMO-101", "customerId": "demo-c1", "status": "Delivered", "total": 183},
    {"id": "DEMO-102", "customerId": "demo-c2", "status": "Packed", "total": 214},
    {"id": "DEMO-103", "customerId": "demo-c1", "status": "Order received", "total": 129},
]


@router.get("/catalog")
def catalog():
    return {"name": "OneVisit Demo Market", "products": PRODUCTS, "categories": CATEGORIES}


@router.get("/dashboard")
def dashboard():
    return {**catalog(), "customers": CUSTOMERS, "orders": ORDERS}

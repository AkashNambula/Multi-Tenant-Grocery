from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from io import BytesIO
from threading import Barrier

from fastapi.testclient import TestClient
from PIL import Image
import pytest
from sqlalchemy import func, select

from app import models as m
from app.main import app
from app.seed import seed_demo

PASSWORD = "Demo1234!"
ROOT = "/api"
LAKSHMI = ROOT + "/stores/lakshmi"
FRESH = ROOT + "/stores/freshmart"
LINE = {"productId": "lakshmi-grains-0", "variantId": "lakshmi-grains-0-v0", "quantity": 2}
ADDRESS = {"id": "testing", "house": "14B", "street": "Garden Lane", "area": "Green Park",
           "city": "Hyderabad", "state": "Telangana", "pin": "500081", "landmark": ""}


def login(client, role, identifier, slug=None, password=PASSWORD):
    response = client.post(ROOT + "/auth/login", json={"role": role, "slug": slug, "identifier": identifier,
                                                       "password": password, "remember": True})
    assert response.status_code == 200, response.text
    return {"Authorization": "Bearer " + response.json()["accessToken"]}


def customer(client, email="asha@example.test", slug="lakshmi"):
    return login(client, "customer", email, slug)


def register(client, number):
    values = {"name": f"Test {number}", "email": f"test{number}@example.test",
              "mobile": f"81234567{number:02d}", "password": PASSWORD}
    path = ROOT + "/auth/lakshmi/register"
    response = client.post(path, json=values)
    assert response.status_code == 201, response.text
    return {"Authorization": "Bearer " + response.json()["accessToken"]}


def add(client, token, line=LINE, action="intent-1"):
    return client.post(LAKSHMI + "/cart/items", headers=token, json={"actionId": action, "line": line})


def set_open(client, token):
    response = client.patch(LAKSHMI + "/admin/settings", headers=token, json={"availability": "open"})
    assert response.status_code == 204, response.text

    response = client.patch(LAKSHMI + "/admin/zones", headers=token, json={"values": {
        "area": "Green Park", "city": "Hyderabad", "pin": "500081", "delivery": 35, "minimum": 100,
    }})
    assert response.status_code == 204, response.text


def checkout(client, token, request="checkout-1", address=ADDRESS):
    return client.post(LAKSHMI + "/checkout", headers=token,
                       json={"requestId": request, "name": "Asha Test", "mobile": "9000000001", "address": address})


def test_schema_seed_and_auth(provisioned):
    with provisioned.begin() as db:
        assert not seed_demo(db)
        assert db.scalar(select(func.count()).select_from(m.Store)) == 3
        assert db.scalar(select(func.count()).select_from(m.Product)) == 216
        assert db.scalar(select(func.count()).select_from(m.Order)) == 24
        assert all(value.startswith("$argon2id$") for value in db.scalars(select(m.User.password_hash)))

    with TestClient(app) as client:
        assert client.get(ROOT + "/ready").status_code == 200
        headers = login(client, "super-admin", "superadmin")
        platform = client.get(ROOT + "/platform/workspace", headers=headers).json()
        assert len(platform["tenants"]) == 3
        assert not platform["orders"] and not platform["customers"]
        assert "password" not in str(platform).lower()
        public = client.get(LAKSHMI).json()
        assert not public["customers"] and not public["orders"] and public["tenants"][0]["username"] == ""
        assert client.get(LAKSHMI + "/admin/workspace", headers=headers).status_code == 403
        old_cookie = client.cookies.get("ov_refresh_super_admin")
        refreshed = client.post(ROOT + "/auth/refresh", json={"role": "super-admin"})
        assert refreshed.status_code == 200, refreshed.text
        assert client.cookies.get("ov_refresh_super_admin") != old_cookie
        with TestClient(app) as replay:
            replay.cookies.set("ov_refresh_super_admin", old_cookie)
            assert replay.post(ROOT + "/auth/refresh", json={"role": "super-admin"}).status_code == 401
        assert client.get(ROOT + "/platform/workspace", headers=headers).status_code == 401

        shop = login(client, "shop-admin", "lakshmi.admin", "lakshmi")
        assert client.get(LAKSHMI + "/admin/workspace", headers=shop).status_code == 200
        assert client.get(FRESH + "/admin/workspace", headers=shop).status_code == 403
        assert client.post(ROOT + "/auth/refresh", json={"role": "shop-admin"}).json()["slug"] == "lakshmi"
        shopper = customer(client)
        assert client.get(FRESH + "/cart", headers=shopper).status_code == 403
        assert client.get(LAKSHMI + "/orders/DB-1100", headers=shopper).status_code == 404
        assert add(client, {}).status_code == 401


def test_dynamic_store_and_permissions(provisioned, smtp):
    with TestClient(app) as client:
        headers = login(client, "super-admin", "superadmin")
        new = {"id": "pilot", "slug": "pilot-market", "name": "Pilot Market", "owner": "Test Owner",
               "username": "pilot.admin", "password": "PilotSecret123", "adminModules": ["inventory"],
               "adminEmail": "pilot-admin@example.test"}
        path = ROOT + "/platform/stores/pilot"
        assert client.put(path, json=new, headers=headers).status_code == 200
        assert client.put(path, json={**new, "slug": "changed"}, headers=headers).status_code == 400
        assert client.put(ROOT + "/platform/stores/duplicate", json={**new, "id": "duplicate"}, headers=headers).status_code == 409
        assert client.get(ROOT + "/stores/pilot-market").json()["tenants"][0]["name"] == "Pilot Market"
        assert smtp.messages[-1]["Subject"] == "Your Shop Admin account has been created"
        assert new["password"] not in smtp.messages[-1].get_content()
        staff = login(client, "shop-admin", "pilot.admin", "pilot-market", password=new["password"])
        assert client.get(ROOT + "/stores/pilot-market/admin/reports", headers=staff).status_code == 403
        denied = client.put(ROOT + "/stores/pilot-market/admin/categories/sample", headers=staff,
                            json={"id": "sample", "name": "Sample", "subcategories": [], "active": True, "sort": 0})
        assert denied.status_code == 403
        assert client.patch(path + "/activation", headers=headers, json={"active": False}).status_code == 204
        assert client.get(ROOT + "/stores/pilot-market").status_code == 410
        assert client.get(ROOT + "/stores/pilot-market/admin/workspace", headers=staff).status_code == 410


def test_checkout_inventory_and_cancellation(provisioned):
    with TestClient(app) as client:
        shop = login(client, "shop-admin", "lakshmi.admin", "lakshmi")
        set_open(client, shop)
        token = register(client, 1)
        assert client.get(LAKSHMI + "/delivery", params={"area": "green park", "city": "Hyderabad", "pin": "500081"}).json()["eligible"]
        assert add(client, token).status_code == 204
        assert add(client, token).status_code == 204
        assert client.get(LAKSHMI + "/cart", headers=token).json()["items"] == [LINE]
        assert checkout(client, token, address={**ADDRESS, "pin": "500000"}).status_code == 400
        placed = checkout(client, token)
        assert placed.status_code == 201, placed.text
        order = placed.json()["order"]
        assert order["payment"] == "Cash on Delivery"
        assert order["total"] == 175
        assert order["items"][0]["price"] == 70
        assert checkout(client, token).json()["id"] == order["id"]
        assert checkout(client, token, address={**ADDRESS, "street": "Changed"}).status_code == 409
        with provisioned() as db:
            assert db.get(m.Inventory, ("lakshmi", LINE["productId"], LINE["variantId"])).stock == Decimal("28")
        patch = LAKSHMI + "/admin/orders/" + order["id"] + "/status"
        assert client.patch(patch, headers=shop, json={"status": "Delivered"}).status_code == 409
        assert client.patch(patch, headers=shop, json={"status": "Packed"}).status_code == 204
        cancel = LAKSHMI + "/orders/" + order["id"] + "/cancel"
        assert client.post(cancel, headers=token).status_code == 204
        assert client.post(cancel, headers=token).status_code == 204
        assert client.get(LAKSHMI + "/orders/" + order["id"], headers=token).json()["history"][-1]["status"] == "Cancelled"
        with provisioned() as db:
            assert db.get(m.Inventory, ("lakshmi", LINE["productId"], LINE["variantId"])).stock == Decimal("30")
            assert db.get(m.Payment, ("lakshmi", order["id"])).status == "Cancelled"
        assert client.post(ROOT + "/auth/password", headers=token,
                           json={"current": PASSWORD, "next": "NewPassword123"}).status_code == 200
        assert client.get(LAKSHMI + "/orders", headers=token).status_code == 401
        login(client, "customer", "test1@example.test", "lakshmi", "NewPassword123")


def test_upload_catalog_and_tenant_ownership(provisioned):
    with TestClient(app) as client:
        shop = login(client, "shop-admin", "lakshmi.admin", "lakshmi")
        endpoint = LAKSHMI + "/uploads/product"
        preview = BytesIO()
        Image.new("RGB", (10, 10), "green").save(preview, "PNG")
        assert client.post(endpoint, headers=shop, files={"file": ("fake.png", b"fake", "image/png")}).status_code == 415
        assert client.post(FRESH + "/uploads/product", headers=shop,
                           files={"file": ("picture.png", preview.getvalue(), "image/png")}).status_code == 403
        upload = client.post(endpoint, headers=shop, files={"file": ("picture.png", preview.getvalue(), "image/png")})
        assert upload.status_code == 201, upload.text
        reference = upload.json()["reference"]
        assert client.get(reference).status_code == 404
        product = {"id": "new-product", "name": "Test product", "sku": "TEST-123", "brand": "Test Brand",
                   "categoryId": "lakshmi-grains", "min": 1, "max": 10, "low": 2,
                   "active": True, "images": [reference],
                   "variants": [{"id": "pack-1", "size": "1", "unit": "Kg", "mrp": 120, "price": 100, "stock": 25}]}
        path = LAKSHMI + "/admin/products/new-product"
        response = client.put(path, headers=shop, json=product)
        assert response.status_code == 204, response.text
        assert client.get(reference).headers["content-type"] == "image/webp"
        assert client.get(LAKSHMI + "/products/new-product").json()["image"] == reference
        assert client.get(FRESH + "/products/new-product").status_code == 404
        assert client.delete(path, headers=shop).status_code == 204
        assert client.get(LAKSHMI + "/products/new-product").status_code == 404


def test_mysql_two_customers_cannot_oversell(provisioned, mysql_enabled):
    if not mysql_enabled:
        pytest.skip("Requires MySQL row locks; set TEST_MYSQL=1.")
    barrier = Barrier(2)
    with TestClient(app) as client:
        shop = login(client, "shop-admin", "lakshmi.admin", "lakshmi")
        set_open(client, shop)
        endpoint = LAKSHMI + "/admin/products/lakshmi-grains-0/variants/lakshmi-grains-0-v0/stock"
        assert client.patch(endpoint, headers=shop, json={"stock": 2, "reason": "Concurrent checkout test"}).status_code == 204

    def purchase(index):
        with TestClient(app) as browser:
            token = register(browser, index)
            assert add(browser, token).status_code == 204
            barrier.wait(15)
            return checkout(browser, token, f"concurrent-{index}").status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(purchase, (2, 3))) == [201, 409]
    with provisioned() as db:
        assert db.get(m.Inventory, ("lakshmi", LINE["productId"], LINE["variantId"])).stock == 0

def test_failed_delivery_reorder_coupons_and_reviews(provisioned):
    with TestClient(app) as client:
        shop = login(client, 'shop-admin', 'lakshmi.admin', 'lakshmi')
        set_open(client, shop)
        with provisioned.begin() as db:
            member = db.scalar(select(m.StoreUser).where(m.StoreUser.tenant_id == 'lakshmi', m.StoreUser.role == 'shop-admin'))
            member.modules = [*member.modules, 'coupons']
        assert client.post(LAKSHMI + '/admin/coupons', headers=shop, json={
            'name': 'Welcome', 'code': 'WELCOME10', 'kind': 'percentage', 'value': 10, 'active': True,
        }).status_code == 204
        token = register(client, 4)
        assert add(client, token).status_code == 204
        quote = client.post(LAKSHMI + '/checkout/quote', headers=token,
                            json={'location': {key: ADDRESS[key] for key in ('area','city','pin')}, 'couponCode':'WELCOME10'})
        assert quote.status_code == 200, quote.text
        assert Decimal(str(quote.json()['coupon']['amount'])) == 14
        placed = client.post(LAKSHMI + '/checkout', headers=token, json={
            'requestId':'with-coupon', 'name':'Test', 'mobile':'9000000001', 'address':ADDRESS,
            'couponCode':'WELCOME10', 'saveAddress':True,
        })
        assert placed.status_code == 201, placed.text
        order = placed.json()['order']
        assert order['total'] == 161
        update = LAKSHMI + '/admin/orders/' + order['id'] + '/status'
        for status in ('Packed', 'Delivery partner assigned', 'Out for Delivery', 'Delivery failed', 'Out for Delivery', 'Delivered'):
            response = client.patch(update, headers=shop, json={'status':status})
            assert response.status_code == 204, response.text
        assert client.post(LAKSHMI + '/orders/' + order['id'] + '/cancel', headers=token).status_code == 409
        response = client.put(LAKSHMI + '/reviews/lakshmi-grains-0', headers=token, json={
            'orderId':order['id'], 'rating':5, 'text':'Arrived as ordered.', 'images':[],
        })
        assert response.status_code == 204, response.text
        public = client.get(LAKSHMI).json()
        review = next(review for review in public['reviews'] if review['text'] == 'Arrived as ordered.')
        assert review['orderId'] == '' and review['customerId'] == ''
        workspace = client.get(LAKSHMI, headers=token).json()
        assert workspace['customers'][0]['addresses'][0]['id'] == ADDRESS['id']
        reorder = client.post(LAKSHMI + '/orders/' + order['id'] + '/reorder', headers=token)
        assert reorder.status_code == 200 and reorder.json()['skipped'] == []
        assert client.get(LAKSHMI + '/cart', headers=token).json()['items'] == [LINE]
        report = client.get(LAKSHMI + '/admin/reports', headers=shop)
        assert report.status_code == 200 and report.json()['delivered'] >= 1
        assert client.post(LAKSHMI + '/checkout', headers=token,
                           json={'requestId':'tampered', 'name':'Test', 'mobile':'9000000001', 'address':ADDRESS, 'total':1}).status_code == 422


def test_insert_only_legacy_import_and_foreign_keys(provisioned, tmp_path):
    import json
    from sqlalchemy.exc import IntegrityError
    from app.seed import demo_seed_data, import_file
    data = demo_seed_data()
    data['products'][0]['name'] = 'Old browser name'
    target = tmp_path / 'legacy.json'
    target.write_text(json.dumps({'format':'onevisit-browser-export-v1', 'database':data}), encoding='utf-8')
    with provisioned.begin() as db:
        db.get(m.Product, ('lakshmi','lakshmi-grains-0')).name = 'MySQL edited name'
    with provisioned.begin() as db:
        counts = import_file(db, target)
        assert counts['inserted'] == 0 and counts['skipped'] > 200
    with provisioned.begin() as db:
        assert import_file(db, target)['inserted'] == 0
        assert db.get(m.Product, ('lakshmi','lakshmi-grains-0')).name == 'MySQL edited name'
    with provisioned.begin() as db:
        with pytest.raises(IntegrityError), db.begin_nested():
            db.add(m.Product(tenant_id='fresh', id='cross-tenant', name='Invalid', sku='CROSS', brand='Test',
                             category_id='lakshmi-grains', active=True, minimum=1, maximum=10, low=1))
            db.flush()


def test_guest_wishlist_and_origin_validation(provisioned):
    with TestClient(app) as client:
        guest = client.put(LAKSHMI + '/wishlist/lakshmi-grains-0', json={'saved':True})
        assert guest.status_code == 204, guest.text
        assert client.get(LAKSHMI).json()['wishlists']['lakshmi::guest'] == ['lakshmi-grains-0']
        token = register(client, 5)
        workspace = client.get(LAKSHMI, headers=token).json()
        assert next(iter(workspace['wishlists'].values())) == ['lakshmi-grains-0']
        assert client.post(ROOT + '/auth/refresh', headers={'Origin':'https://outside.example'},
                           json={'role':'customer','slug':'lakshmi'}).status_code == 403
        assert client.post(ROOT + '/auth/refresh', headers={'Origin':'https://freshmart.onevisit.site'},
                           json={'role':'customer','slug':'lakshmi'}).status_code == 403
        assert client.post(ROOT + '/auth/logout', headers={'Origin':'https://freshmart.onevisit.site'},
                           json={'role':'customer','slug':'lakshmi'}).status_code == 403
        assert client.get(LAKSHMI + '/orders', headers=token).status_code == 200
        assert client.get(LAKSHMI + '/products', params={'q':'Rice', 'size':2}).json()['count'] >= 2


def test_development_loopback_origins(provisioned, monkeypatch):
    from app.config import settings
    monkeypatch.setattr(settings, "app_env", "development")
    with TestClient(app) as client:
        for origin in ("http://localhost:5174", "http://127.0.0.1:5175", "http://[::1]:5174"):
            headers = {"Origin": origin, "Access-Control-Request-Method": "POST",
                       "Access-Control-Request-Headers": "content-type"}
            preflight = client.options(ROOT + "/auth/refresh", headers=headers)
            assert preflight.status_code == 200
            assert preflight.headers["access-control-allow-origin"] == origin
            response = client.post(ROOT + "/auth/refresh?restore=true", headers={"Origin": origin},
                                   json={"role": "customer", "slug": "lakshmi"})
            assert response.status_code == 204, response.text
        origin = {"Origin": "http://localhost:5174"}
        registration_values = {
            "name": "Development origin test", "mobile": "8123456799", "email": "origin-port@example.test",
            "password": PASSWORD,
        }
        registration = client.post(ROOT + "/auth/lakshmi/register", headers=origin, json=registration_values)
        assert registration.status_code == 201, registration.text
        assert registration.headers["access-control-allow-origin"] == origin["Origin"]
        monkeypatch.setattr(settings, "app_env", "production")
        response = client.post(ROOT + "/auth/refresh?restore=true", headers={"Origin": "http://localhost:5174"},
                               json={"role": "customer", "slug": "lakshmi"})
        assert response.status_code == 403
        monkeypatch.setattr(settings, "app_env", "development")
        for origin in ("http://localhost.evil.example:5174", "http://192.168.1.10:5174", "https://outside.example"):
            assert not settings.allows_origin(origin)

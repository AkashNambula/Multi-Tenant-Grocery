from datetime import timedelta
import re

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app import models as m
from app.main import app
from app.services import invitations
from test_grocery import ADDRESS, FRESH, LAKSHMI, ROOT, login

PUBLIC = ROOT + "/business/store-requests"
REQUESTS = ROOT + "/platform/store-requests"
VALUES = {"owner": "Demo Owner", "storeName": "River Market", "email": "river-owner@example.test",
          "phone": "9876543210", "location": "Pune", "message": "Stocking everyday groceries."}
READY = "owner-setup-password"
LOCAL = {"Origin": "http://localhost:5173"}


def test_demo_isolated_and_read_only(provisioned, smtp):
    with TestClient(app) as client:
        assert client.get(ROOT + "/directory").json()["tenants"] == []
        catalog = client.get(ROOT + "/demo/catalog").json()
        dashboard = client.get(ROOT + "/demo/dashboard").json()
        assert catalog["products"] == dashboard["products"]
        assert catalog["categories"] == dashboard["categories"]
        category_ids = {category["id"] for category in catalog["categories"]}
        assert len(category_ids) == 12
        assert {row["category"] for row in catalog["products"]} == category_ids
        assert "customers" not in catalog
        assert all(row["id"].startswith("demo-") for row in catalog["products"] + dashboard["customers"])
        assert all(row["id"].startswith("DEMO-") for row in dashboard["orders"])
        admin = login(client, "super-admin", "superadmin")
        demo = {**admin, "Origin": "https://demo.onevisit.site"}
        assert client.get(ROOT + "/demo/dashboard", headers=demo).status_code == 200
        assert client.get(ROOT + "/platform/workspace", headers=demo).status_code == 403
        assert client.get(LAKSHMI, headers={"Referer": "http://localhost:5173/store/demo/admin"}).status_code == 403
        assert client.post(PUBLIC, headers=demo, json=VALUES).status_code == 403
        assert client.post(ROOT + "/demo/catalog", json={}).status_code == 405
        checkout = {"requestId": "demo-order", "name": "Sample", "mobile": "9876543210", "address": ADDRESS}
        assert client.post(ROOT + "/stores/demo/checkout", json=checkout).status_code == 403
        assert client.post(ROOT + "/auth/demo/register", json={
            "name": "Sample", "email": "demo@example.test", "mobile": "9876543210", "password": READY,
        }).status_code == 403
        assert client.get(ROOT + "/stores/demo").status_code == 403
        assert client.put(ROOT + "/platform/stores/sample", headers=admin, json={
            "id": "sample", "slug": "demo", "name": "Sample", "owner": "Owner",
            "username": "sample.admin", "adminEmail": "sample@example.test", "password": READY,
        }).status_code == 400
        assert not smtp.messages
    with provisioned() as db:
        assert db.scalar(select(func.count()).select_from(m.Store)) == 3
        assert db.scalar(select(func.count()).select_from(m.Order)) == 24
        assert db.scalar(select(func.count()).select_from(m.StoreRequest)) == 0


def test_request_approval_and_password_setup(provisioned, smtp, monkeypatch):
    with TestClient(app) as client:
        assert client.get(REQUESTS, params={"status": "pending"}).status_code == 401
        assert client.post(PUBLIC, json={**VALUES, "email": "bad-email"}).status_code == 422
        assert client.post(PUBLIC, json=VALUES).status_code == 202
        assert client.post(PUBLIC, json={**VALUES, "storeName": "  River  Market "}).status_code == 202
        assert not smtp.messages
        shop = login(client, "shop-admin", "lakshmi.admin", "lakshmi")
        assert client.get(REQUESTS, params={"status": "pending"}, headers=shop).status_code == 403
        admin = login(client, "super-admin", "superadmin")
        result = client.get(REQUESTS, params={"status": "pending"}, headers=admin).json()
        request_id, = [row["id"] for row in result["items"]]
        path = f"{REQUESTS}/{request_id}/decision"
        approval = {"status": "approved", "reason": "Business details verified.",
                    "slug": "river-market", "username": "river.admin"}
        assert client.post(path, headers=admin, json={**approval, "slug": "lakshmi"}).status_code == 409
        assert client.post(path, headers=admin, json={**approval, "username": "lakshmi.admin"}).status_code == 409
        approved = client.post(path, headers={**admin, **LOCAL}, json=approval)
        assert approved.status_code == 200, approved.text
        store_id = approved.json()["storeId"]
        assert approved.json()["status"] == "approved"
        assert client.post(path, headers=admin, json=approval).json()["storeId"] == store_id
        assert client.post(path, headers=admin, json={"status": "rejected", "reason": "Already reviewed"}).status_code == 409
        assert len(smtp.messages) == 1
        message = smtp.messages[0].get_content()
        assert str(smtp.messages[0]["To"]) == VALUES["email"]
        assert "http://localhost:5173/store/river-market" in message
        assert "Shop Admin portal: http://localhost:5173/store/river-market/admin" in message
        token = re.search(r"setup-password#([A-Za-z0-9_-]{43})", message)[1]
        assert READY not in message
        signin = ROOT + "/auth/login"
        login_values = {"role": "shop-admin", "slug": "river-market", "identifier": "river.admin", "password": READY}
        assert client.post(signin, json=login_values).status_code == 401
        setup = ROOT + "/auth/river-market/setup-password"
        form = {"token": token, "password": READY, "confirm": READY}
        assert client.post(ROOT + "/auth/lakshmi/setup-password", json=form).status_code == 400
        assert client.post(setup, json={**form, "confirm": "wrong-password"}).status_code == 422
        clock = invitations.utcnow()
        monkeypatch.setattr(invitations, "utcnow", lambda: clock + timedelta(hours=25))
        assert client.post(setup, json=form).status_code == 400
        resend = ROOT + f"/platform/stores/{store_id}/invitation"
        assert client.post(resend, headers=admin).status_code == 204
        replacement = smtp.messages[-1].get_content()
        assert "https://river-market.onevisit.site/admin/setup-password#" in replacement
        assert client.post(setup, json=form).status_code == 400
        new_code = re.search(r"setup-password#([A-Za-z0-9_-]{43})", replacement)[1]
        assert client.post(setup, json={**form, "token": new_code}).status_code == 204
        assert client.post(setup, json={**form, "token": new_code}).status_code == 400
        owner = login(client, "shop-admin", "river.admin", "river-market", password=READY)
        assert client.get(FRESH + "/admin/workspace", headers=owner).status_code == 403
        assert client.get(ROOT + "/directory").json()["tenants"] == []
        assert client.get(ROOT + "/stores/river-market").json()["tenants"][0]["name"] == "River Market"
        assert client.post(PUBLIC, json={**VALUES, "storeName": "Second River Market"}).status_code == 202
        pending = client.get(REQUESTS, params={"status": "pending"}, headers=admin).json()["items"]
        duplicate = f"{REQUESTS}/{pending[0]['id']}/decision"
        assert client.post(duplicate, headers=admin, json={**approval, "slug": "second-river",
                                                           "username": "second.admin"}).status_code == 409
    with provisioned() as db:
        assert db.scalar(select(func.count()).select_from(m.Store)) == 4
        assert db.scalar(select(func.count()).select_from(m.User).where(m.User.username == "river.admin")) == 1
        assert db.scalar(select(func.count()).select_from(m.ShopInvitation)) == 1


def test_request_rejection_and_rate_limit(provisioned, smtp):
    with TestClient(app) as client:
        assert client.post(PUBLIC, json=VALUES).status_code == 202
        admin = login(client, "super-admin", "superadmin")
        row, = client.get(REQUESTS, params={"status": "pending"}, headers=admin).json()["items"]
        decision = {"status": "rejected", "reason": "Outside the service area."}
        response = client.post(f"{REQUESTS}/{row['id']}/decision", headers=admin, json=decision)
        assert response.status_code == 200 and response.json()["reason"] == decision["reason"]
        rejected = client.get(REQUESTS, params={"status": "rejected"}, headers=admin).json()
        assert rejected["items"][0]["storeId"] is None
        for number in range(4):
            assert client.post(PUBLIC, json={**VALUES, "email": f"owner{number}@example.test"}).status_code == 202
        assert client.post(PUBLIC, json=VALUES).status_code == 429
        assert not smtp.messages

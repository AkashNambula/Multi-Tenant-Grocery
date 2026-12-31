from datetime import timedelta
import re

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select

from app import models as m
from app.config import settings
from app.database import utcnow
from app.main import app
from app.services import otp
from test_grocery import LAKSHMI, PASSWORD, ROOT, add, checkout, customer, login, set_open

AUTH = ROOT + "/auth"
REQUEST = AUTH + "/otp/request"
VERIFY = AUTH + "/otp/verify"
RESET = AUTH + "/password/reset"
NEW_PASSWORD = "new-testing-password"
SHOPPER = {"role": "customer", "slug": "lakshmi", "email": "asha@example.test"}


def recovery(scope):
    return {**scope, "purpose": "password-reset"}


@pytest.mark.parametrize("role,slug,identifier,address", [
    ("super-admin", None, "superadmin", "platform@example.test"),
    ("shop-admin", "lakshmi", "lakshmi.admin", "shop@example.test"),
    ("customer", "lakshmi", "asha@example.test", "asha@example.test"),
])
def test_password_reset_revokes_sessions(provisioned, smtp, role, slug, identifier, address):
    if role == "shop-admin":
        with provisioned.begin() as db:
            db.scalar(select(m.User).where(m.User.username == identifier)).email = address
    scope = {"role": role, "slug": slug, "email": address}
    with TestClient(app) as client, TestClient(app) as other:
        previous = login(client, role, identifier, slug)
        if role == "super-admin":
            assert client.patch(ROOT + "/platform/recovery-email", headers=previous, json={"email": address}).status_code == 204
            assert client.get(ROOT + "/platform/workspace", headers=previous).json()["recoveryEmail"] == address
        second_session = login(other, role, identifier, slug)
        assert client.post(REQUEST, json=recovery(scope)).status_code == 202
        code = smtp.code(address)
        assert re.fullmatch(r"[0-9]{6}", code)
        verified = client.post(VERIFY, json={**recovery(scope), "code": code})
        assert verified.status_code == 200
        assert client.post(VERIFY, json={**recovery(scope), "code": code}).status_code == 400
        values = {**scope, "token": verified.json()["token"], "password": NEW_PASSWORD}
        assert client.post(RESET, json={**values, "confirm": PASSWORD}).status_code == 422
        assert client.post(RESET, json={**values, "confirm": NEW_PASSWORD}).status_code == 204
        assert client.post(RESET, json={**values, "confirm": NEW_PASSWORD}).status_code == 400
        assert client.get(AUTH + "/session", headers=previous).status_code == 401
        assert other.get(AUTH + "/session", headers=second_session).status_code == 401
        assert other.post(AUTH + "/refresh", json={"role": role, "slug": slug}).status_code == 401
        assert client.post(AUTH + "/login", json={"role": role, "slug": slug, "identifier": identifier,
                                                  "password": PASSWORD}).status_code == 401
        assert login(client, role, identifier, slug, password=NEW_PASSWORD)


def test_expiry_resend_attempt_limit_and_tenant_scope(provisioned, smtp, monkeypatch):
    clock = utcnow()
    monkeypatch.setattr(otp, "utcnow", lambda: clock)
    codes = iter([12345, 246810, 135790, 777777, 999999])
    monkeypatch.setattr(otp.secrets, "randbelow", lambda _limit: next(codes))
    scope = recovery(SHOPPER)
    other_scope = {**scope, "slug": "freshmart"}
    with TestClient(app) as client:
        other_session = customer(client, slug="freshmart")
        assert client.post(REQUEST, json=scope).status_code == 202
        assert smtp.code(scope["email"]) == "012345"
        assert client.post(REQUEST, json=scope).headers["Retry-After"] == "60"
        clock += timedelta(seconds=17)
        cooldown = client.post(REQUEST, json=scope)
        assert cooldown.status_code == 429
        assert cooldown.headers["Retry-After"] == "43"
        assert cooldown.json()["retryAfter"] == 43
        assert client.post(REQUEST, json=other_scope).status_code == 202
        assert client.post(VERIFY, json={**other_scope, "code": "012345"}).status_code == 400
        clock += timedelta(seconds=43)
        assert client.post(REQUEST, json=scope).status_code == 202
        assert client.post(VERIFY, json={**scope, "code": "012345"}).status_code == 400
        for _ in range(4):
            assert client.post(VERIFY, json={**scope, "code": "000000"}).status_code == 400
        assert client.post(VERIFY, json={**scope, "code": "135790"}).status_code == 400
        with provisioned() as db:
            rows = list(db.scalars(select(m.EmailChallenge)))
            assert max(row.attempts for row in rows) == 5
            assert {row.code_digest for row in rows}.isdisjoint({"012345", "246810", "135790"})
        clock += timedelta(minutes=5)
        assert client.post(VERIFY, json={**other_scope, "code": "246810"}).status_code == 400
        assert client.post(REQUEST, json=scope).status_code == 202
        proof = client.post(VERIFY, json={**scope, "code": "777777"}).json()["token"]
        values = {**SHOPPER, "token": proof, "password": NEW_PASSWORD, "confirm": NEW_PASSWORD}
        assert client.post(RESET, json={**values, "slug": "freshmart"}).status_code == 400
        assert client.post(RESET, json=values).status_code == 204
        assert client.get(AUTH + "/session", headers=other_session).status_code == 200
        clock += timedelta(minutes=1)
        assert client.post(REQUEST, json=scope).status_code == 202
        values["token"] = client.post(VERIFY, json={**scope, "code": "999999"}).json()["token"]
        clock += timedelta(minutes=5)
        assert client.post(RESET, json=values).status_code == 400


def test_rate_limits_and_enumeration_resistance(provisioned, smtp, monkeypatch):
    clock = utcnow()
    monkeypatch.setattr(otp, "utcnow", lambda: clock)
    known = recovery(SHOPPER)
    unknown = {**known, "email": "missing@example.test"}
    with TestClient(app) as client:
        for _ in range(5):
            existing = client.post(REQUEST, json=known)
            missing = client.post(REQUEST, json=unknown)
            assert existing.status_code == missing.status_code == 202
            assert existing.json() == missing.json()
            clock += timedelta(minutes=1)
        assert len(smtp.messages) == 5
        assert client.post(REQUEST, json=known).status_code == client.post(REQUEST, json=unknown).status_code == 429
        for index in range(18):
            assert client.post(REQUEST, json={**known, "email": f"missing{index}@example.test"}).status_code == 202
        assert client.post(REQUEST, json={**known, "email": "another@example.test"}).status_code == 429
        for _ in range(60):
            assert client.post(VERIFY, json={**unknown, "code": "000000"}).status_code == 400
        assert client.post(VERIFY, json={**unknown, "code": "000000"}).status_code == 429


def test_failed_smtp_cannot_issue_a_usable_reset_code(provisioned, smtp, monkeypatch):
    monkeypatch.setattr(otp.secrets, "randbelow", lambda _limit: 123456)
    smtp.fail = True
    with TestClient(app) as client:
        response = client.post(REQUEST, json=recovery(SHOPPER))
        assert response.status_code == 202 and response.json()["retryAfter"] == 60
        assert client.post(VERIFY, json={**recovery(SHOPPER), "code": "123456"}).status_code == 400
        assert not smtp.messages
        monkeypatch.setattr(settings, "smtp_username", "")
        assert client.post(REQUEST, json=recovery(SHOPPER)).status_code == 503
    with provisioned() as db:
        assert not any(db.scalars(select(m.EmailChallenge.delivered)))


def test_signup_needs_no_smtp_and_supports_password_recovery(provisioned, smtp, monkeypatch):
    path = AUTH + "/lakshmi/register"
    registration = {"name": "New Shopper", "email": "new-shopper@example.test", "mobile": "9876543001",
                    "password": PASSWORD}
    with TestClient(app) as client:
        with monkeypatch.context() as no_smtp:
            no_smtp.setattr(settings, "smtp_username", "")
            created = client.post(path, json=registration)
            assert created.status_code == 201
            assert "ov_refresh_lakshmi" in client.cookies
            assert not smtp.messages
            conflicting = {**registration, "email": "different-shopper@example.test"}
            assert client.post(path, json=conflicting).status_code == 409
        scope = {"role": "customer", "slug": "lakshmi", "email": registration["email"]}
        assert client.post(REQUEST, json=scope).status_code == 202
        code = smtp.code(registration["email"])
        assert client.post(VERIFY, json={**scope, "slug": "freshmart", "code": code}).status_code == 400
        assert client.post(VERIFY, json={**scope, "code": code}).status_code == 200
    with provisioned() as db:
        user = db.scalar(select(m.User).where(m.User.email == registration["email"]))
        assert user.email_verified is None


def test_order_email_events_and_delivery_failure_do_not_change_orders(provisioned, smtp):
    with TestClient(app) as client:
        staff = login(client, "shop-admin", "lakshmi.admin", "lakshmi")
        set_open(client, staff)
        shopper = customer(client)
        assert add(client, shopper).status_code == 204
        placed = checkout(client, shopper)
        assert placed.status_code == 201
        order_id = placed.json()["id"]
        assert checkout(client, shopper).json()["id"] == order_id
        assert len(smtp.messages) == 1
        assert order_id in smtp.messages[0].get_content()
        status = LAKSHMI + f"/admin/orders/{order_id}/status"
        assert client.patch(status, headers=staff, json={"status": "Packed"}).status_code == 204
        assert client.patch(status, headers=staff, json={"status": "Packed"}).status_code == 204
        assert client.post(LAKSHMI + f"/orders/{order_id}/cancel", headers=shopper).status_code == 204
        assert [str(message["Subject"]) for message in smtp.messages] == [
            "Order confirmation", "Order status update", "Order cancelled",
        ]
        assert {str(message["To"]) for message in smtp.messages} == {SHOPPER["email"]}
        smtp.fail = True
        assert add(client, shopper, action="second-cart").status_code == 204
        placed = checkout(client, shopper, request="second-checkout")
        assert placed.status_code == 201
        order = client.get(LAKSHMI + "/orders/" + placed.json()["id"], headers=shopper)
        assert order.status_code == 200 and order.json()["status"] == "Order received"

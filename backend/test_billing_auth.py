from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

import models
import rate_limits
from database import Base, get_db
from main import app
from routes import auth
from security import hash_password

# Synthetic values used only by the fixture's isolated database.
PASSWORD = "Cinnamon ovens after noon 42"
NEW_PASSWORD = "Espresso setup uses 91 beans"


@pytest.fixture
def environment(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    monkeypatch.setenv("JWT_SECRET", "integration-test-only-key-not-for-deployment")
    monkeypatch.setattr(rate_limits, "limiter", rate_limits.MemoryRateLimiter())
    sent = []

    class FakeEmail:
        def send_link(self, to, purpose, token):
            sent.append((to, purpose, token))

    monkeypatch.setattr(auth, "email_service", FakeEmail())
    with Session(engine) as db:
        now = datetime.utcnow()
        password_hash = hash_password(PASSWORD)
        db.add_all([
            models.Cafe(id=1, name="Test Café", business_name="Test Business", gstin="27ABCDE1234F1Z5"),
            models.Cafe(id=2, name="Other café"),
            models.User(id=1, cafe_id=1, name="Owner", email="owner@example.test", password_hash=password_hash,
                        role="owner", email_verified_at=now),
            models.User(id=2, cafe_id=1, name="Staff", email="staff@example.test", password_hash=password_hash,
                        role="staff", email_verified_at=now),
            models.User(id=3, cafe_id=1, name="Verify", email="verify@example.test", password_hash=password_hash,
                        role="staff"),
            models.User(id=4, cafe_id=2, name="Other owner", email="other@example.test", password_hash=password_hash,
                        role="owner", email_verified_at=now),
            models.Item(id=1, cafe_id=1, name="Beans", unit="kg", stock=1.5),
            models.MenuItem(id=1, cafe_id=1, name="Coffee", price=10.05, is_available=1),
            models.MenuItem(id=2, cafe_id=2, name="Other coffee", price=9, is_available=1),
            models.MenuItemIngredient(menu_item_id=1, inventory_item_id=1, quantity_used=.05),
            models.Table(id=1, cafe_id=1, name="Window", status="available", capacity=4),
        ])
        db.commit()

    def isolated_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = isolated_db
    try:
        with TestClient(app) as client:
            yield client, engine, sent
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def signin(client, role="owner", password=PASSWORD):
    response = client.post("/auth/login", json={"email": role + "@example.test", "password": password})
    assert response.status_code == 200, response.json()
    return response.json()


def headers(data):
    return {"Authorization": "Bearer " + data["token"]}


def payload(**kwargs):
    return {"cafe_id": 1, "items": [{"menu_item_id": 1, "quantity": 2, "unit_price": .01}],
            "total_amount": .01, "discount_amount": 99, "service_charge_amount": 123, **kwargs}


def test_cash_change_totals_receipt_and_snapshot(environment):
    client, engine, _ = environment
    owner = headers(signin(client))
    staff = headers(signin(client, "staff"))
    assert client.get("/charges/public?cafe_id=1").json() == []
    gst = {"name": "GST", "type": "percentage", "value": "5", "applies_to": "all", "active": True}
    packaging = {"name": "Packaging charge", "type": "flat", "value": "2.75", "applies_to": "takeaway", "active": True}
    gst_id = client.post("/charges/", json=gst, headers=owner).json()["id"]
    assert client.post("/charges/", json=packaging, headers=owner).status_code == 201
    assert len(client.get("/charges/public?cafe_id=1").json()) == 1
    assert len(client.get("/charges/public?cafe_id=1&order_type=takeaway").json()) == 2

    body = payload(order_type="takeaway", discount_type="fixed", discount_value="1.00", cafe_id=2)
    quote = client.post("/orders/quote", json=body, headers=staff)
    assert quote.status_code == 200, quote.json()
    assert quote.json()["total_amount"] == 22.81
    assert quote.json()["discount_amount"] == 1
    created = client.post("/orders/", json=body, headers=staff)
    assert created.status_code == 201, created.json()
    order = created.json()
    assert order["cafe_id"] == 1
    assert order["total_amount"] == 22.81
    assert order["subtotal"] == 20.10
    assert order["bill_business_name"] == "Test Business"
    assert order["bill_gstin"] == "27ABCDE1234F1Z5"
    assert [row["amount"] for row in order["charges"]] == [.96, 2.75]
    assert order["order_items"][0]["unit_price"] == 10.05
    with Session(engine) as db:
        assert db.get(models.Item, 1).stock == 1.4

    assert client.patch(f"/charges/{gst_id}", json={**gst, "value": "10"}, headers=owner).status_code == 200
    assert client.get(f"/orders/{order['id']}", headers=staff).json()["charges"] == order["charges"]

    key = f"/orders/{order['id']}/payment"
    quote = client.post(key + "/quote", json={"amount_tendered": "20"}, headers=staff).json()
    assert quote["short_by"] == 2.81 and quote["can_confirm"] is False
    assert client.patch(key, json={"payment_method": "cash"}, headers=staff).status_code == 400
    assert client.patch(key, json={"payment_method": "cash", "amount_tendered": "20"}, headers=staff).status_code == 400
    assert client.patch(key, json={"payment_method": "upi", "amount_tendered": "50"}, headers=staff).status_code == 400
    response = client.patch(key, json={"payment_method": "cash", "amount_tendered": "50"}, headers=staff)
    assert response.status_code == 200, response.json()
    assert response.json()["amount_tendered"] == 50
    assert response.json()["change_returned"] == 27.19
    assert client.patch(key, json={"payment_method": "upi"}, headers=staff).status_code == 409
    data = client.get("/revenue/summary", headers=owner).json()
    assert data["total_revenue"] == 22.81
    assert data["charges_by_name"] == {"GST": .96, "Packaging charge": 2.75}
    assert data["total_charges_collected"] == 3.71
    assert client.get("/revenue/daily-settlement?opening_float=100", headers=owner).json()["expected_cash"] == 122.81
    assert "Packaging charge 2.75" in client.get("/revenue/export/csv", headers=owner).text


def test_public_order_ignores_client_adjustments_and_limits_quantities(environment):
    client, _, _ = environment
    created = client.post("/orders/", json=payload(discount_type="fixed", discount_value="999", table_id=1)).json()
    assert created["total_amount"] == 20.1
    assert not created["charges"] and created["table_id"] is None
    assert client.get("/menu/qr/1").status_code == 200
    assert client.get("/menu/qr/1").headers["content-type"] == "image/png"
    for items in ([{"menu_item_id": 1, "quantity": 21}], [{"menu_item_id": 1, "quantity": 1}] * 51):
        assert client.post("/orders/", json=payload(items=items)).status_code == 422
    assert client.post("/orders/", json=payload(items=[{"menu_item_id": 1, "quantity": 12}] * 2)).status_code == 400
    assert client.post("/orders/", json=payload(note="x" * 35_000)).status_code == 413
    staff = headers(signin(client, "staff"))
    response = client.patch(f"/orders/{created['id']}/payment", json={"payment_method": "upi"}, headers=staff)
    assert response.status_code == 200 and response.json()["amount_tendered"] is None
    assert client.post(f"/orders/{created['id']}/create-payment-qr", headers=staff).status_code in (404, 405)


def test_verification_is_explicit_single_use_and_tokens_are_hashed(environment):
    client, engine, sent = environment
    email = {"email": "verify@example.test"}
    assert client.post("/auth/login", json={**email, "password": PASSWORD}).status_code == 401
    assert client.post("/auth/register", json=email).status_code == 404
    known = client.post("/auth/resend-verification", json=email)
    unknown = client.post("/auth/resend-verification", json={"email": "missing@example.test"})
    assert (known.status_code, known.json()) == (unknown.status_code, unknown.json())
    token = sent[-1][2]
    with Session(engine) as db:
        record = db.query(models.EmailToken).one()
        assert record.token_hash != token and len(record.token_hash) == 64
        assert record.used_at is None
    assert client.get("/auth/verify-email", params={"token": token}).status_code == 405
    assert client.post("/auth/verify-email", json={"token": token}).status_code == 200
    assert client.post("/auth/verify-email", json={"token": token}).status_code == 400
    assert signin(client, "verify")["user"]["role"] == "staff"


def test_refresh_rotation_reuse_logout_and_change_password(environment):
    client, engine, _ = environment
    session = signin(client)
    with Session(engine) as db:
        assert db.query(models.RefreshSession).one().token_hash != session["refresh_token"]
    rotated = client.post("/auth/refresh", json={"refresh_token": session["refresh_token"]})
    assert rotated.status_code == 200
    assert rotated.json()["refresh_token"] != session["refresh_token"]
    assert client.post("/auth/refresh", json={"refresh_token": session["refresh_token"]}).status_code == 401
    assert client.get("/auth/me", headers=headers(rotated.json())).status_code == 401
    current = signin(client)
    assert client.post("/auth/logout", headers=headers(current)).status_code == 204
    assert client.get("/auth/me", headers=headers(current)).status_code == 401
    current = signin(client)
    for weak in ("", "password123", "short"):
        assert client.post("/auth/change-password", headers=headers(current),
                           json={"old_password": PASSWORD, "new_password": weak}).status_code == 400
    assert client.post("/auth/change-password", headers=headers(current),
                       json={"old_password": PASSWORD, "new_password": NEW_PASSWORD}).status_code == 200
    assert client.get("/auth/me", headers=headers(current)).status_code == 401
    assert signin(client, password=NEW_PASSWORD)["expires_in"] == 1200


def test_password_reset_expiry_reuse_and_session_revocation(environment):
    client, engine, sent = environment
    current = signin(client)
    reset = {"email": "owner@example.test"}
    assert client.post("/auth/forgot-password", json=reset).status_code == 202
    expired = sent[-1][2]
    with Session(engine) as db:
        db.query(models.EmailToken).one().expires_at = datetime.utcnow() - timedelta(seconds=1)
        db.commit()
    assert client.post("/auth/reset-password", json={"token": expired, "password": NEW_PASSWORD}).status_code == 400
    assert client.post("/auth/forgot-password", json=reset).status_code == 202
    token = sent[-1][2]
    assert client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD}).status_code == 200
    assert client.post("/auth/reset-password", json={"token": token, "password": NEW_PASSWORD}).status_code == 400
    assert client.get("/auth/me", headers=headers(current)).status_code == 401
    assert client.post("/auth/refresh", json={"refresh_token": current["refresh_token"]}).status_code == 401


def test_access_and_refresh_expire_independently(environment, monkeypatch):
    import time
    from types import SimpleNamespace
    import security

    client, engine, _ = environment
    current = signin(client)
    monkeypatch.setattr(security, "time", SimpleNamespace(time=lambda: time.time() + 1201))
    assert client.get("/auth/me", headers=headers(current)).status_code == 401
    assert client.post("/auth/refresh", json={"refresh_token": current["refresh_token"]}).status_code == 200
    latest = signin(client)
    with Session(engine) as db:
        from account_service import digest
        db.query(models.RefreshSession).filter_by(token_hash=digest(latest["refresh_token"])).update(
            {"expires_at": datetime.utcnow() - timedelta(seconds=1)})
        db.commit()
    assert client.post("/auth/refresh", json={"refresh_token": latest["refresh_token"]}).status_code == 401


def test_invite_roles_last_owner_and_deactivation(environment):
    client, _, sent = environment
    admin = headers(signin(client))
    invite = client.post("/team/invite", json={"email": "New@Example.Test", "name": "New Staff"}, headers=admin)
    assert invite.status_code == 202, invite.json()
    token = sent[-1][2]
    assert client.post("/auth/accept-invite", json={"token": token, "password": NEW_PASSWORD}).status_code == 200
    assert client.post("/auth/accept-invite", json={"token": token, "password": NEW_PASSWORD}).status_code == 400
    invited = signin(client, "new", NEW_PASSWORD)
    assert invited["user"]["role"] == "staff"
    assert invited["user"]["email"] == "new@example.test"
    member_id = invited["user"]["id"]
    assert client.patch("/team/1", json={"role": "staff"}, headers=admin).status_code == 409
    assert client.patch("/team/4", json={"is_active": False}, headers=admin).status_code == 404
    assert client.patch(f"/team/{member_id}", json={"role": "owner"}, headers=admin).status_code == 200
    assert client.get("/auth/me", headers=headers(invited)).status_code == 401
    invited = signin(client, "new", NEW_PASSWORD)
    assert invited["user"]["role"] == "owner"
    assert client.patch(f"/team/{member_id}", json={"is_active": False}, headers=admin).status_code == 200
    assert client.get("/auth/me", headers=headers(invited)).status_code == 401
    assert client.post("/auth/refresh", json={"refresh_token": invited["refresh_token"]}).status_code == 401


@pytest.mark.parametrize("method,path,body", [
    ("GET", "/auth/settings", None), ("PATCH", "/auth/settings", {}),
    ("POST", "/auth/test-swipe-connection", {}), ("GET", "/charges/", None),
    ("POST", "/charges/", {"name":"Test","type":"flat","value":"1"}),
    ("PATCH", "/charges/1", {"name":"Test","type":"flat","value":"1"}), ("DELETE", "/charges/1", None),
    ("GET", "/team/", None), ("POST", "/team/invite", {"name":"Person","email":"person@example.test"}),
    ("PATCH", "/team/2", {"is_active":False}), ("GET", "/revenue/summary", None), ("GET", "/revenue/export/csv", None),
    ("GET", "/revenue/daily-settlement", None), ("GET", "/reports/dashboard", None),
    ("GET", "/reports/inventory", None), ("GET", "/reports/export/csv", None),
    ("DELETE", "/items/clear-all", None), ("DELETE", "/items/1", None),
    ("DELETE", "/menu/items/1", None), ("DELETE", "/menu/categories/1", None), ("DELETE", "/suppliers/1", None),
])
def test_staff_cannot_use_owner_routes(environment, method, path, body):
    client, _, _ = environment
    staff = headers(signin(client, "staff"))
    assert client.request(method, path, json=body, headers=staff).status_code == 403
    assert client.get("/tables/", headers=staff).status_code == 200


def test_rate_limits_and_proxy_validation(environment, monkeypatch):
    client, engine, _ = environment
    monkeypatch.setenv("LOGIN_RATE_LIMIT", "5")
    monkeypatch.setenv("CLIENT_IP_HEADER", "x-forwarded-for")
    monkeypatch.setenv("TRUSTED_PROXY_CIDRS", "10.42.0.0/24")
    for i in range(5):
        response = client.post("/auth/login", json={"email": "owner@example.test", "password": "incorrect"},
                               headers={"X-Forwarded-For": f"198.51.100.{i}"})
        assert response.status_code == 401
    with Session(engine) as db:
        assert db.get(models.User, 1).locked_until > datetime.utcnow()
    response = client.post("/auth/login", json={"email": "other@example.test", "password": "incorrect"},
                           headers={"X-Forwarded-For": "203.0.113.10"})
    assert response.status_code == 429 and int(response.headers["Retry-After"]) > 0

    monkeypatch.setenv("EMAIL_RATE_LIMIT", "2")
    for _ in range(2):
        assert client.post("/auth/forgot-password", json={"email": "unknown@example.test"}).status_code == 202
    assert client.post("/auth/resend-verification", json={"email": "verify@example.test"}).status_code == 429
    monkeypatch.setenv("PUBLIC_MENU_RATE_LIMIT", "1")
    assert client.get("/menu/categories").status_code == 200
    assert client.get("/menu/items").status_code == 429
    monkeypatch.setenv("PUBLIC_ORDER_RATE_LIMIT", "1")
    assert client.post("/orders/", json=payload()).status_code == 201
    assert client.post("/orders/", json=payload()).status_code == 429


def test_bootstrap_owner_without_public_signup(environment, monkeypatch):
    import sys
    from scripts import create_owner

    client, engine, sent = environment
    monkeypatch.setattr(create_owner, "SessionLocal", lambda: Session(engine))
    monkeypatch.setattr(create_owner, "getpass", lambda _: NEW_PASSWORD)
    monkeypatch.setattr(sys, "argv", ["create_owner", "--cafe-id", "1", "--email", "BOOTSTRAP@example.test",
                                     "--name", "Recovery Owner", "--mark-verified"])
    create_owner.main()
    assert sent == []
    assert signin(client, "bootstrap", NEW_PASSWORD)["user"]["role"] == "owner"


def test_authenticated_limit_is_per_user(environment, monkeypatch):
    client, _, _ = environment
    monkeypatch.setenv("AUTHENTICATED_RATE_LIMIT", "1")
    owner = headers(signin(client))
    staff = headers(signin(client, "staff"))
    assert client.get("/auth/me", headers=owner).status_code == 200
    hit = client.get("/auth/workspace", headers=owner)
    assert hit.status_code == 429 and int(hit.headers["Retry-After"]) > 0
    assert client.get("/auth/me", headers=staff).status_code == 200

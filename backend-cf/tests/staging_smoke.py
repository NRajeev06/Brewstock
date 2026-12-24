"""End-to-end checks against the locally isolated Cloudflare staging Worker only."""
import concurrent.futures
import json
from pathlib import Path
import sys

import httpx

URL = "http://127.0.0.1:55635"
ORIGIN = "http://127.0.0.1:4173"


def status(response, expected):
    assert response.status_code == expected, (response.request.method, response.request.url.path, response.status_code)
    return response


def auth(session):
    return {"Authorization": "Bearer " + session["token"]}


def main():
    fixtures = json.loads((Path(sys.argv[1]) / "fixtures.local.json").read_text())
    password, updated = fixtures["password"], fixtures["new_password"]

    with httpx.Client(base_url=URL, timeout=20) as client:
        def sign_in(name, secret=password):
            # Separate synthetic clients exercise the address and account buckets independently.
            address = 10 + ("owner", "staff", "verify", "invite", "reset").index(name)
            return status(client.post("/auth/login", json={"email": name + "@example.test", "password": secret},
                                      headers={"CF-Connecting-IP": f"198.51.100.{address}"}), 200).json()

        assert status(client.get("/health"), 200).json()["status"] == "healthy"
        cors = status(client.options("/auth/login", headers={"Origin": ORIGIN, "Access-Control-Request-Method": "POST",
                      "Access-Control-Request-Headers": "content-type"}), 200)
        assert cors.headers["access-control-allow-origin"] == ORIGIN
        first = sign_in("owner")
        session = status(client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]}), 200).json()
        assert session["refresh_token"] != first["refresh_token"]
        status(client.post("/auth/refresh", json={"refresh_token": first["refresh_token"]}), 401)
        status(client.get("/auth/me", headers=auth(session)), 401)
        owner, staff = auth(sign_in("owner")), auth(sign_in("staff"))
        assert status(client.get("/auth/me", headers=staff), 200).json()["user"]["role"] == "staff"
        for path in ("/team/", "/charges/", "/auth/settings", "/reports/inventory", "/revenue/summary",
                     "/revenue/export/csv", "/reports/export/csv"):
            status(client.get(path, headers=staff), 403)
        status(client.delete("/items/1", headers=staff), 403)
        status(client.get("/tables/", headers=staff), 200)

        for kind, path in (("verify", "/auth/verify-email"), ("invite", "/auth/accept-invite"), ("reset", "/auth/reset-password")):
            body = {"token": fixtures[kind]}
            if kind != "verify":
                body["password"] = updated
            status(client.post(path, json=body), 200)
            status(client.post(path, json=body), 400)
            assert sign_in(kind, updated if kind != "verify" else password)["user"]["role"] == "staff"
        status(client.post("/auth/verify-email", json={"token": fixtures["expired"]}), 400)
        status(client.post("/auth/register", json={}), 422)
        existing = status(client.post("/auth/forgot-password", json={"email": "owner@example.test"}), 202).json()
        missing = status(client.post("/auth/forgot-password", json={"email": "missing@example.test"}), 202).json()
        assert existing == missing
        status(client.post("/auth/resend-verification", json={"email": "missing@example.test"}), 202)
        for _ in range(2):
            status(client.post("/auth/resend-verification", json={"email": "missing@example.test"}), 202)
        throttled = status(client.post("/auth/resend-verification", json={"email": "missing@example.test"}), 429)
        assert 0 < int(throttled.headers["retry-after"]) <= 300
        status(client.post("/auth/resend-verification", json={"email": "missing2@example.test"}), 202)
        status(client.post("/auth/forgot-password", json={"email": "missing@example.test"}), 202)

        invited = status(client.get("/team/", headers=owner), 200).json()
        staff_id = next(u["id"] for u in invited if u["email"] == "staff@example.test")
        status(client.patch(f"/team/{staff_id}", json={"is_active": False}, headers=owner), 200)
        status(client.get("/auth/me", headers=staff), 401)
        status(client.patch(f"/team/{staff_id}", json={"is_active": True}, headers=owner), 200)
        staff = auth(sign_in("staff"))

        assert status(client.get("/menu/items?cafe_id=1"), 200).json()[0]["name"] == "Flat white"
        qr = status(client.get("/menu/qr/1"), 200)
        assert qr.content.startswith(b"\x89PNG\r\n\x1a\n") and qr.headers["content-type"] == "image/png"
        assert "/menu/1" in status(client.get("/menu/qr/1/url"), 200).json()["url"]
        assert any(o["subtotal"] is None and o["total_amount"] == 105 for o in status(client.get("/orders/", headers=staff), 200).json())
        assert status(client.get("/charges/public?cafe_id=1"), 200).json() == []

        gst = {"name": "GST", "type": "percentage", "value": "5", "applies_to": "all", "active": True}
        charge = status(client.post("/charges/", headers=owner, json=gst), 201).json()
        status(client.post("/charges/", headers=owner, json={
            "name": "Packaging charge", "type": "flat", "value": "3.00", "applies_to": "takeaway", "active": True
        }), 201)
        order = {"cafe_id": 1, "order_type": "takeaway",
                 "items": [{"menu_item_id": 1, "quantity": 2, "unit_price": 0.01}], "total_amount": 0.01}
        quote = status(client.post("/orders/quote", json=order), 200).json()
        created = status(client.post("/orders/", json=order), 201).json()
        assert quote["total_amount"] == created["total_amount"] == 24.11
        assert created["subtotal"] == 20.10 and created["order_items"][0]["unit_price"] == 10.05
        assert [c["amount"] for c in created["charges"]] == [1.01, 3]
        assert created["bill_gstin"] == "27ABCDE1234F1Z5"
        assert status(client.get("/items/1", headers=staff), 200).json()["stock"] == 2.8
        status(client.patch(f"/charges/{charge['id']}", headers=owner, json={**gst, "value": "10"}), 200)
        order_id = created["id"]
        fetched = status(client.get(f"/orders/{order_id}", headers=staff), 200).json()
        assert fetched["charges"] == created["charges"]
        payment = f"/orders/{order_id}/payment"
        preview = status(client.post(payment + "/quote", headers=staff, json={"amount_tendered": "20.00"}), 200).json()
        assert not preview["can_confirm"] and preview["short_by"] == 4.11
        status(client.patch(payment, headers=staff, json={"payment_method": "cash"}), 400)
        status(client.patch(payment, headers=staff, json={"payment_method": "cash", "amount_tendered": "20"}), 400)
        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as executor:
            payments = list(executor.map(lambda _: client.patch(payment, headers=staff, json={
                "payment_method": "cash", "amount_tendered": "50.00"}), range(2)))
        assert sorted(r.status_code for r in payments) == [200, 409]
        paid = next(r.json() for r in payments if r.status_code == 200)
        assert paid["amount_tendered"] == 50 and paid["change_returned"] == 25.89
        paid_report = status(client.get("/revenue/summary", headers=owner), 200).json()
        assert paid_report["total_revenue"] == 24.11 and paid_report["total_charges_collected"] == 4.01

        dine = status(client.post("/orders/", headers=staff, json={**order, "table_id": 1, "order_type": "dine_in"}), 201).json()
        assert status(client.get("/tables/", headers=staff), 200).json()[0]["status"] == "occupied"
        status(client.patch(f"/orders/{dine['id']}/payment", headers=staff, json={"payment_method": "upi"}), 200)
        assert status(client.get("/tables/", headers=staff), 200).json()[0]["status"] == "available"
        card = status(client.post("/orders/", headers=staff, json=order), 201).json()
        status(client.post(f"/orders/{card['id']}/trigger-card-terminal", headers=staff), 200)
        assert status(client.get(f"/orders/{card['id']}", headers=staff), 200).json()["payment_method"] == "card"
        status(client.post(f"/orders/{dine['id']}/create-payment-qr", headers=staff), 404)
        assert "Packaging charge 3.00" in status(client.get("/revenue/export/csv", headers=owner), 200).text
        stock_csv = b"Name,Quantity,Unit Price,Unit\nStaging Cinnamon,10,34.50,kg\n"
        assert status(client.post("/items/import", headers=owner, files={"file": ("sample.csv", stock_csv, "text/csv")}),
                      200).json()["imported"] == 1
        assert "Staging Cinnamon" in status(client.get("/reports/export/csv", headers=owner), 200).text
        status(client.post("/orders/", json={**order, "note": "x" * 35_000}), 413)
        status(client.post("/orders/", json={**order, "items": [order["items"][0]] * 51}), 422)
        status(client.post("/orders/", json={**order, "items": [{"menu_item_id": 1, "quantity": 21}]}), 422)
        status(client.post("/auth/change-password", headers=staff, json={"old_password": password, "new_password": updated}), 200)
        status(client.get("/auth/me", headers=staff), 401)
        status(client.post("/auth/logout", headers=auth(sign_in("staff", updated))), 204)

        for i in range(5):
            r = client.post("/auth/login", json={"email": f"unlisted{i}@example.test", "password": "not the password"},
                            headers={"Origin": ORIGIN, "CF-Connecting-IP": "198.51.100.44"})
            status(r, 401)
        limited = status(client.post("/auth/login", json={"email": "owner@example.test", "password": "incorrect"},
                                      headers={"Origin": ORIGIN, "CF-Connecting-IP": "198.51.100.44"}), 429)
        assert int(limited.headers["Retry-After"]) > 0
        assert limited.headers["Access-Control-Expose-Headers"] == "Retry-After"
    print("Local Worker staging smoke passed: Hyperdrive, CORS, accounts, token expiry/reuse, roles, rate limiting, QR, billing, concurrency, stock import, CSV.")


if __name__ == "__main__":
    main()

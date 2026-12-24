"""Exercise customer signup with a fake Brevo transport and an in-memory database.

Run with FastAPI, httpx, SQLAlchemy, pg8000, and argon2-cffi installed:
python backend-cf/tests/registration_smoke.py
"""
import json
from pathlib import Path
import sys
from types import ModuleType, SimpleNamespace
from urllib.parse import parse_qs, urlsplit

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

messages = []
workers = ModuleType("workers")


def worker_request(url, **options):
    return url, options


async def brevo_fetch(request):
    url, options = request
    assert url == "https://api.brevo.com/v3/smtp/email"
    assert options["headers"]["api-key"] == "local-test-key"
    assert options["redirect"] == "manual"
    messages.append(json.loads(options["body"]))
    return SimpleNamespace(ok=True)


workers.fetch = brevo_fetch
workers.Request = worker_request
sys.modules["workers"] = workers
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import models
from database import Base, get_db
from routes import auth, tables
import security
from worker_config import WorkerConfigMiddleware

app = FastAPI()
app.include_router(auth.router)
app.include_router(tables.router)


async def allow_request(*_args, **_kwargs):
    pass


def main():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        original = models.Cafe(name="Existing Café")
        db.add(original)
        db.flush()
        db.add(models.Table(cafe_id=original.id, name="Private test table", capacity=4))
        db.commit()
        original_id = original.id

    async def local_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = local_db
    auth.enforce = auth.enforce_email = security.enforce = allow_request
    env = SimpleNamespace(APP_ENV="production", RATE_LIMITER=object(), JWT_SECRET="local synthetic secret " * 3,
                          EMAIL_FROM="sender@example.test",
                          FRONTEND_URL="https://frontend.example.test", CORS_ORIGINS="https://frontend.example.test")
    wrapped = WorkerConfigMiddleware(app)

    async def worker_app(scope, receive, send):
        await wrapped({**scope, "env": env}, receive, send)

    email = "customer@example.test"
    credentials = {"email": email, "password": "Test owner password 928"}
    details = {"name": "Test Owner", "cafe_name": "New Café", "password": credentials["password"]}
    with TestClient(worker_app) as client:
        assert client.post("/auth/register", json={"email": email}).status_code == 503
        assert not messages
        env.EMAIL_API_KEY = "local-test-key"
        assert client.post("/auth/register", json={"email": email.upper()}).status_code == 202
        assert len(messages) == 1
        assert messages[-1]["sender"]["email"] == env.EMAIL_FROM
        assert messages[-1]["to"] == [{"email": email}]
        link = urlsplit(messages[-1]["textContent"].splitlines()[-1])
        assert link.path == "/complete-registration"
        token = parse_qs(link.fragment)["token"][0]
        with Session(engine) as db:
            assert db.query(models.Cafe).count() == 1
            assert db.query(models.User).count() == 0
        assert client.post("/auth/login", json=credentials).status_code == 401
        tampered = ("A" if token[0] != "A" else "B") + token[1:]
        assert client.post("/auth/complete-registration", json={**details, "token": tampered}).status_code == 400
        assert client.post("/auth/complete-registration", json={**details, "token": token}).status_code == 201
        assert client.post("/auth/complete-registration", json={**details, "token": token}).status_code == 409
        with Session(engine) as db:
            assert db.query(models.Cafe).count() == 2
            assert db.query(models.User).count() == 1
        result = client.post("/auth/login", json=credentials)
        assert result.status_code == 200, result.status_code
        session = result.json()
        assert session["user"]["role"] == "owner"
        assert session["user"]["cafe_id"] != original_id
        headers = {"Authorization": "Bearer " + session["token"]}
        workspace = client.get("/auth/workspace", headers=headers)
        assert workspace.status_code == 200 and workspace.json()["name"] == "New Café"
        tables_response = client.get(f"/tables/?cafe_id={original_id}", headers=headers)
        assert tables_response.status_code == 200 and tables_response.json() == []
        assert client.get("/auth/me", headers={"Authorization": "Bearer " + token}).status_code == 401
        assert client.post("/auth/complete-registration", json={**details, "token": session["token"]}).status_code == 400
        assert client.post("/auth/refresh", json={"refresh_token": session["refresh_token"]}).status_code == 200

    print("Verified signup, Brevo payload, link replay rejection, login, refresh and workspace isolation.")


if __name__ == "__main__":
    main()

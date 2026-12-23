"""Exercise the Worker Google routes with a mock HTTPS provider and an isolated DB."""
import importlib
import sys
from pathlib import Path
from types import ModuleType
from urllib.parse import parse_qs
from datetime import datetime

from argon2 import PasswordHasher
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, declarative_base
from sqlalchemy.pool import StaticPool


def test_google_link_and_sign_in(monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1] / "src"))
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    database = ModuleType("database")
    database.Base = declarative_base()

    async def get_db():
        with Session(engine) as db:
            yield db

    database.get_db = get_db
    worker_runtime = ModuleType("workers")
    worker_runtime.Request = object
    worker_runtime.fetch = None
    monkeypatch.setitem(sys.modules, "database", database)
    monkeypatch.setitem(sys.modules, "workers", worker_runtime)
    models = importlib.import_module("models")
    google = importlib.import_module("routes.google_accounts")
    security = importlib.import_module("security")
    settings = {"GOOGLE_CLIENT_ID": "test-client", "GOOGLE_CLIENT_SECRET": "fixture-secret",
                "FRONTEND_URL": "https://staging.example.test", "JWT_SECRET": "isolated-tests-only-at-least-32-bytes"}

    async def allow(*args, **kwargs):
        return None

    subjects = {
        "valid": {"email": "owner@example.test", "email_verified": True, "sub": "subject-1"},
        "different": {"email": "owner@example.test", "email_verified": True, "sub": "subject-2"},
        "unverified": {"email": "owner@example.test", "email_verified": False, "sub": "subject-1"},
        "unknown": {"email": "outside@example.test", "email_verified": True, "sub": "subject-3"},
    }

    class MockResponse:
        ok = True

        def __init__(self, payload):
            self.payload = payload

        async def json(self):
            return self.payload

    async def provider(url, **args):
        assert args["redirect"] == "error"
        if url == "https://oauth2.googleapis.com/token":
            fields = parse_qs(args["body"])
            assert fields["client_id"] == ["test-client"]
            assert fields["redirect_uri"] == ["https://staging.example.test/google-sign-in"]
            assert fields["code_verifier"] == ["A" * 43]
            return MockResponse({"access_token": fields["code"][0]})
        assert url == "https://openidconnect.googleapis.com/v1/userinfo"
        return MockResponse(subjects[args["headers"]["Authorization"].removeprefix("Bearer ")])

    monkeypatch.setattr(google, "getenv", settings.get)
    monkeypatch.setattr(security, "getenv", settings.get)
    monkeypatch.setattr(google, "enforce", allow)
    monkeypatch.setattr(google, "fetch", provider)
    database.Base.metadata.create_all(engine)
    password = "Local owner passphrase for QA"
    with Session(engine) as db:
        db.add(models.Cafe(id=1, name="Test shop"))
        db.add(models.User(id=1, name="Test owner", role="owner", cafe_id=1, email="owner@example.test",
                           password_hash=PasswordHasher().hash(password), email_verified_at=datetime.utcnow(), is_active=True))
        db.commit()

    app = FastAPI()
    app.include_router(google.router)
    with TestClient(app) as client:
        config = client.get("/auth/google/config")
        assert config.json() == {"enabled": True, "client_id": "test-client", "redirect_uri": "https://staging.example.test/google-sign-in"}

        def sign_in(code, supplied=None):
            payload = {"code": code, "verifier": "A" * 43}
            if supplied is not None:
                payload["password"] = supplied
            return client.post("/auth/google/sign-in", json=payload)

        assert sign_in("valid").status_code == 401
        assert sign_in("unknown", password).status_code == 401
        assert sign_in("unverified", password).status_code == 401
        assert sign_in("valid", "incorrect password").status_code == 401
        assert sign_in("valid", password).status_code == 200
        assert sign_in("valid").status_code == 200
        assert sign_in("different").status_code == 401
        assert sign_in("different", password).status_code == 409
        with Session(engine) as db:
            assert db.query(models.User).count() == 1
            db.get(models.User, 1).is_active = False
            db.commit()
        assert sign_in("valid").status_code == 401
    engine.dispose()

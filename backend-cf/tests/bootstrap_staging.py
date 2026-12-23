"""Prepare a new or empty database on the isolated loopback PostgreSQL service.

Run using the backend test Python environment, with the clean Worker staging
directory as the sole argument. It writes only synthetic secrets there.
"""
import hashlib
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
from datetime import datetime, timedelta

from argon2 import PasswordHasher
import psycopg2

ROOT = Path(__file__).resolve().parents[2]
HOST, PORT, USER, DATABASE = "127.0.0.1", 55571, "brewstock_test", "brewstock_worker_staging"
DSN = f"postgresql://{USER}@{HOST}:{PORT}/{DATABASE}"


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Pass the clean local staging directory.")
    scratch = Path(sys.argv[1]).resolve()
    config = json.loads((scratch / "wrangler.jsonc").read_text(encoding="utf-8-sig"))
    if (config["name"] != "brewstock-billing-staging" or config["vars"]["APP_ENV"] != "staging"
            or config["hyperdrive"][0]["id"] != "0" * 32 or (scratch / ".dev.vars").exists()):
        raise SystemExit("Refusing to seed outside a clean staging checkout.")
    os.environ["DATABASE_URL"] = DSN
    sys.path.insert(0, str(ROOT / "backend"))
    from database import Base, engine

    server = psycopg2.connect(host=HOST, port=PORT, user=USER, dbname="postgres")
    server.autocommit = True
    with server.cursor() as cursor:
        cursor.execute("SELECT 1 FROM pg_database WHERE datname = %s", (DATABASE,))
        if cursor.fetchone() is None:
            cursor.execute("CREATE DATABASE brewstock_worker_staging")
    server.close()
    conn = psycopg2.connect(DSN)
    conn.autocommit = True
    with conn.cursor() as cursor:
        cursor.execute("SELECT count(*) FROM pg_tables WHERE schemaname='public'")
        if cursor.fetchone()[0]:
            raise SystemExit("The staging database is not empty.")
        cursor.execute("SHOW listen_addresses")
        if cursor.fetchone()[0] not in ("127.0.0.1", "localhost"):
            raise SystemExit("The staging database must listen only on loopback.")

        legacy = subprocess.check_output(["git", "show", "origin/smooth-navigation:backend/models.py"], cwd=ROOT).decode()
        exec(compile(legacy, "legacy_models.py", "exec"), {"__name__": "legacy_models"})
        # Explicit fixture creation is confined to this guarded disposable database.
        Base.metadata.create_all(engine)
        cursor.execute((ROOT / "backend/migrations/001_billing_auth.sql").read_text(encoding="utf-8"))
        fixtures = {"password": secrets.token_urlsafe(24), "new_password": secrets.token_urlsafe(24)}
        hasher = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
        stored = hasher.hash(fixtures["password"])
        cursor.execute("INSERT INTO cafes(name,currency_symbol,swipe_terminal_type,business_name,gstin) "
                       "VALUES ('Local Worker QA','₹','simulated','Local Worker QA','27ABCDE1234F1Z5')")
        for kind in ("owner", "staff", "verify", "invite", "reset"):
            cursor.execute("INSERT INTO users(cafe_id,name,email,password_hash,role,is_active,email_verified_at) "
                           "VALUES (1,%s,%s,%s,%s,true,%s) RETURNING id",
                           (kind, kind + "@example.test", stored, "owner" if kind == "owner" else "staff",
                            datetime.utcnow() if kind in ("owner", "staff", "reset") else None))
            user_id = cursor.fetchone()[0]
            if kind in ("verify", "invite", "reset"):
                token = secrets.token_urlsafe(32)
                fixtures[kind] = token
                cursor.execute("INSERT INTO email_tokens(user_id,purpose,token_hash,expires_at) VALUES (%s,%s,%s,%s)",
                               (user_id, kind, hashlib.sha256(token.encode()).hexdigest(), datetime.utcnow() + timedelta(hours=1)))
        expired = secrets.token_urlsafe(32)
        fixtures["expired"] = expired
        cursor.execute("INSERT INTO email_tokens(user_id,purpose,token_hash,expires_at) VALUES (3,'verify',%s,%s)",
                       (hashlib.sha256(expired.encode()).hexdigest(), datetime.utcnow() - timedelta(seconds=1)))
        cursor.execute("INSERT INTO tables(cafe_id,name,status,capacity) VALUES (1,'Patio','available',4)")
        cursor.execute("INSERT INTO items(cafe_id,name,unit,stock,min_stock,unit_price) VALUES (1,'Coffee bean','kg',3,0.1,60)")
        cursor.execute("INSERT INTO menu_items(cafe_id,name,is_available,price) VALUES (1,'Flat white',1,10.05)")
        cursor.execute("INSERT INTO menu_item_ingredients(menu_item_id,inventory_item_id,quantity_used) VALUES (1,1,0.1)")
        cursor.execute("INSERT INTO orders(cafe_id,total_amount,status,payment_status) VALUES (1,105,'completed','unpaid')")
        cursor.execute("SELECT count(*) FROM pg_class WHERE relrowsecurity AND "
                       "relname IN ('charges','order_charges','email_tokens','refresh_sessions')")
        assert cursor.fetchone()[0] == 4
    conn.close()
    (scratch / "fixtures.local.json").write_text(json.dumps(fixtures), encoding="utf-8")
    (scratch / ".dev.vars").write_text("JWT_SECRET=" + secrets.token_urlsafe(48) + "\n", encoding="utf-8")
    print("Isolated migration applied and synthetic staging fixtures ready.")


if __name__ == "__main__":
    main()

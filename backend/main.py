from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
import os, models
from sqlalchemy import inspect, text
from database import engine, SessionLocal
from security import require_owner
from routes import items, stock, suppliers, reports, menu, orders, tables, revenue, auth, customers

if engine.dialect.name == "sqlite":
    os.makedirs("data", exist_ok=True)
    # Run legacy SQLite migrations for existing local DBs
    with engine.connect() as conn:
        for stmt in [
            "ALTER TABLE cafes ADD COLUMN currency_symbol TEXT DEFAULT '₹'",
            "ALTER TABLE cafes ADD COLUMN admin_password TEXT DEFAULT 'admin123'",
            "ALTER TABLE cafes ADD COLUMN upi_id TEXT DEFAULT 'merchant@upi'",
            "ALTER TABLE cafes ADD COLUMN swipe_terminal_ip TEXT DEFAULT '192.168.1.100'",
            "ALTER TABLE cafes ADD COLUMN swipe_terminal_port INTEGER DEFAULT 8080",
            "ALTER TABLE cafes ADD COLUMN swipe_terminal_type TEXT DEFAULT 'simulated'",
            "ALTER TABLE cafes ADD COLUMN razorpay_key_id TEXT DEFAULT ''",
            "ALTER TABLE cafes ADD COLUMN razorpay_key_secret TEXT DEFAULT ''",
            "ALTER TABLE cafes ADD COLUMN upi_integration_type TEXT DEFAULT 'p2p'",
            "ALTER TABLE cafes ADD COLUMN theme TEXT DEFAULT 'dark'",
            "ALTER TABLE cafes ADD COLUMN nav_layout TEXT DEFAULT 'top'",
            "ALTER TABLE orders ADD COLUMN razorpay_qr_id TEXT DEFAULT ''",
            "ALTER TABLE orders ADD COLUMN payment_transaction_id TEXT DEFAULT ''",
            "ALTER TABLE orders ADD COLUMN customer_id INTEGER",
            "ALTER TABLE orders ADD COLUMN discount_amount REAL DEFAULT 0.0",
            "ALTER TABLE orders ADD COLUMN discount_type TEXT DEFAULT 'none'",
            "ALTER TABLE orders ADD COLUMN discount_value REAL DEFAULT 0.0",
            "ALTER TABLE orders ADD COLUMN service_charge_amount REAL DEFAULT 0.0",
            "ALTER TABLE orders ADD COLUMN loyalty_points_redeemed INTEGER DEFAULT 0",
            "ALTER TABLE orders ADD COLUMN loyalty_points_earned INTEGER DEFAULT 0",
        ]:
            try:
                conn.execute(text(stmt))
                conn.commit()
            except Exception:
                pass

models.Base.metadata.create_all(bind=engine)

# Create performance indexes for multi-tenant queries
with engine.connect() as conn:
    for idx_sql in [
        "CREATE INDEX IF NOT EXISTS ix_items_cafe_id ON items (cafe_id)",
        "CREATE INDEX IF NOT EXISTS ix_orders_cafe_created ON orders (cafe_id, created_at)",
        "CREATE INDEX IF NOT EXISTS ix_orders_cafe_status ON orders (cafe_id, status)",
        "CREATE INDEX IF NOT EXISTS ix_menu_items_cafe_id ON menu_items (cafe_id)",
        "CREATE INDEX IF NOT EXISTS ix_menu_categories_cafe_id ON menu_categories (cafe_id)",
        "CREATE INDEX IF NOT EXISTS ix_tables_cafe_id ON tables (cafe_id)",
        "CREATE INDEX IF NOT EXISTS ix_suppliers_cafe_id ON suppliers (cafe_id)",
        "CREATE INDEX IF NOT EXISTS ix_customers_cafe_id ON customers (cafe_id)",
        "CREATE INDEX IF NOT EXISTS ix_stock_log_item_id ON stock_log (item_id)",
    ]:
        try:
            conn.execute(text(idx_sql))
            conn.commit()
        except Exception:
            conn.rollback()

# Ensure new User credential columns exist on existing SQLite or Postgres tables
_inspector = inspect(engine)
if "users" in _inspector.get_table_names():
    _user_cols = {c["name"] for c in _inspector.get_columns("users")}
    with engine.connect() as conn:
        if "email" not in _user_cols:
            conn.execute(text("ALTER TABLE users ADD COLUMN email VARCHAR"))
            conn.commit()
        if "password_hash" not in _user_cols:
            conn.execute(text("ALTER TABLE users ADD COLUMN password_hash VARCHAR"))
            conn.commit()
        try:
            conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users (email)"))
            conn.commit()
        except Exception:
            conn.rollback()

_startup_db = SessionLocal()
try:
    if not _startup_db.query(models.Cafe).filter(models.Cafe.id == 1).first():
        _startup_db.add(models.Cafe(
            id=1,
            name="BrewStock Cafe",
            currency_symbol="₹",
            admin_password=os.getenv("OWNER_PASSWORD", "admin123"),
            upi_id="merchant@upi",
            swipe_terminal_ip="192.168.1.100",
            swipe_terminal_port=8080,
            swipe_terminal_type="simulated",
            upi_integration_type="p2p",
            theme="dark",
            nav_layout="top",
        ))
        _startup_db.commit()
    if engine.dialect.name == "postgresql":
        _startup_db.execute(text(
            "SELECT setval(pg_get_serial_sequence('cafes', 'id'), COALESCE((SELECT MAX(id) FROM cafes), 1))"
        ))
        _startup_db.commit()
    items.cleanup_numeric_units(_startup_db)

    # Ensure each registered user with credentials owns a separate Cafe workspace
    _registered_users = (
        _startup_db.query(models.User)
        .filter(models.User.email.isnot(None), models.User.password_hash.isnot(None))
        .order_by(models.User.id.asc())
        .all()
    )
    _seen_cafe_ids: set[int] = set()
    _reassigned = False
    for _u in _registered_users:
        if _u.cafe_id in _seen_cafe_ids:
            _new_cafe = models.Cafe(
                name=f"{_u.name}'s Cafe",
                currency_symbol="₹",
                admin_password=os.getenv("OWNER_PASSWORD", "admin123"),
                upi_id="merchant@upi",
                swipe_terminal_ip="192.168.1.100",
                swipe_terminal_port=8080,
                swipe_terminal_type="simulated",
                upi_integration_type="p2p",
                theme="dark",
                nav_layout="top",
            )
            _startup_db.add(_new_cafe)
            _startup_db.flush()
            _u.cafe_id = _new_cafe.id
            _u.role = "owner"
            _seen_cafe_ids.add(_new_cafe.id)
            _reassigned = True
        else:
            _seen_cafe_ids.add(_u.cafe_id)
    if _reassigned:
        _startup_db.commit()
finally:
    _startup_db.close()

app = FastAPI(
    title="BrewStock API",
    description="Café POS and inventory management backend",
    version="2.0.0"
)

_cors_env = os.getenv("CORS_ORIGINS")
_raw_cors = "http://localhost:5173" if _cors_env is None else _cors_env
_cors_origins = [
    clean
    for origin in _raw_cors.split(",")
    for clean in [origin.strip().rstrip("/")]
    if clean and clean != "*"
]

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(items.router, dependencies=[Depends(require_owner)])
app.include_router(stock.router, dependencies=[Depends(require_owner)])
app.include_router(suppliers.router, dependencies=[Depends(require_owner)])
app.include_router(reports.router, dependencies=[Depends(require_owner)])
app.include_router(menu.router)
app.include_router(orders.router)
app.include_router(tables.router, dependencies=[Depends(require_owner)])
app.include_router(revenue.router, dependencies=[Depends(require_owner)])
app.include_router(customers.router, dependencies=[Depends(require_owner)])


@app.get("/")
def root(_: dict = Depends(require_owner)):
    return {"status": "ok", "app": "BrewStock", "version": "2.0.0"}


@app.get("/health")
def health():
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
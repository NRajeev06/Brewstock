import sqlite3

conn = sqlite3.connect("data/brewstock.db")
cursor = conn.cursor()

try:
    cursor.execute("ALTER TABLE orders ADD COLUMN table_id INTEGER")
    print("Added table_id")
except:
    print("table_id already exists")

try:
    cursor.execute("ALTER TABLE orders ADD COLUMN payment_status TEXT DEFAULT 'unpaid'")
    print("Added payment_status")
except:
    print("payment_status already exists")

try:
    cursor.execute("ALTER TABLE orders ADD COLUMN payment_method TEXT")
    print("Added payment_method")
except:
    print("payment_method already exists")

try:
    cursor.execute("ALTER TABLE orders ADD COLUMN paid_at DATETIME")
    print("Added paid_at")
except:
    print("paid_at already exists")

cursor.execute("""
CREATE TABLE IF NOT EXISTS tables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    cafe_id INTEGER,
    name TEXT NOT NULL,
    capacity INTEGER DEFAULT 4,
    status TEXT DEFAULT 'available',
    reserved_name TEXT,
    reserved_time DATETIME,
    reserved_phone TEXT
)
""")
print("Tables table ready")

try:
    cursor.execute("INSERT INTO cafes (name) VALUES ('BrewStock Cafe')")
    print("Cafe created!")
except:
    print("Cafe may already exist")

conn.commit()
conn.close()
print("All done!")
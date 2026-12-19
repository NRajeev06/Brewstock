import os
import sys
import io
from datetime import date
from fastapi.testclient import TestClient

# Ensure backend path is in sys.path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from main import app
from database import Base, get_db
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from security import get_optional_owner
import models

def test_csv_import_workflow():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)

    def isolated_db():
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_db] = isolated_db
    app.dependency_overrides[get_optional_owner] = lambda: {"cafe_id": 1, "user_id": 1, "role": "owner"}
    try:
        with Session(engine) as db, TestClient(app) as client:
            run_tests(db, client)
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def run_tests(db, client):
    print("=== Running CSV Import Verification Tests ===")

    # Setup Cafe ID 1
    cafe = db.query(models.Cafe).filter(models.Cafe.id == 1).first()
    if not cafe:
        cafe = models.Cafe(id=1, name="Test Cafe")
        db.add(cafe)
        db.commit()

    # Test 1: UTF-8 standard CSV with custom headers, currencies, thousand separators
    csv1 = """Item Description,Category,Qty,Unit Cost,Unit,Exp Date,Vendor
Dark Roast Coffee Beans,Beverages,50.5,"₹ 1,200.50",kg,2026-12-31,Roast Masters
Oat Milk,Dairy,30.0,"$ 150.00",litres,15/08/2026,Dairy Co
"""
    res1 = client.post("/items/import?cafe_id=1", files={"file": ("test1.csv", csv1.encode("utf-8"), "text/csv")})
    assert res1.status_code == 200, f"Test 1 failed: {res1.text}"
    data1 = res1.json()
    print("Test 1 (Standard UTF-8) Result:", data1)
    assert data1["imported"] == 2 or data1["updated"] == 2

    # Verify Item 1 values in DB
    item1 = db.query(models.Item).filter(models.Item.cafe_id == 1, models.Item.name == "Dark Roast Coffee Beans").first()
    assert item1 is not None
    assert item1.stock == 50.5
    assert item1.unit_price == 1200.50
    assert item1.expiry_date == date(2026, 12, 31)

    # Test 2: Semicolon delimited CSV with UTF-8 BOM
    csv2 = "\ufeffProduct;Group;Current Stock Level;Rate;Measurement;Expiry\nChai Powder;Beverages;20;85.5;kg;2026/10/20\n"
    res2 = client.post("/items/import?cafe_id=1", files={"file": ("test2.csv", csv2.encode("utf-8-sig"), "text/csv")})
    assert res2.status_code == 200, f"Test 2 failed: {res2.text}"
    data2 = res2.json()
    print("Test 2 (Semicolon & BOM) Result:", data2)
    assert data2["imported"] >= 1 or data2["updated"] >= 1

    # Test 3: UTF-16 LE encoded CSV (Windows Excel export format)
    csv3 = "Item Title\tStock Quantity\tUnit Price\nPaper Cups\t1000\t1.50\n"
    res3 = client.post("/items/import?cafe_id=1", files={"file": ("test3.csv", csv3.encode("utf-16-le"), "text/csv")})
    assert res3.status_code == 200, f"Test 3 failed: {res3.text}"
    data3 = res3.json()
    print("Test 3 (UTF-16 Tab Delimited) Result:", data3)

    # Test 4: Headerless CSV fallback (Column 0 name, Column 1 stock, Column 2 price)
    csv4 = "Espresso Beans, 15.0, 550.00, kg\n"
    res4 = client.post("/items/import?cafe_id=1", files={"file": ("test4.csv", csv4.encode("utf-8"), "text/csv")})
    assert res4.status_code == 200, f"Test 4 failed: {res4.text}"
    data4 = res4.json()
    print("Test 4 (Headerless CSV) Result:", data4)

    # Test 5: Re-importing existing item updates values smoothly
    csv5 = "Item Name,Stock,Unit Price\nDark Roast Coffee Beans,75.0,1250.00\n"
    res5 = client.post("/items/import?cafe_id=1", files={"file": ("test5.csv", csv5.encode("utf-8"), "text/csv")})
    assert res5.status_code == 200, f"Test 5 failed: {res5.text}"
    data5 = res5.json()
    print("Test 5 (Update Existing Item) Result:", data5)
    assert data5["updated"] == 1
    db.expire_all()

    item1_updated = db.query(models.Item).filter(models.Item.cafe_id == 1, models.Item.name == "Dark Roast Coffee Beans").first()
    assert item1_updated.stock == 75.0
    assert item1_updated.unit_price == 1250.00

    print("✅ All CSV Import Verification Tests Passed Successfully!")

if __name__ == "__main__":
    test_csv_import_workflow()

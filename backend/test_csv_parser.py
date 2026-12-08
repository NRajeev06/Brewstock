import sys
import os
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from routes.items import normalize_header, normalize_unit, parse_float, parse_date, decode_bytes

def test_headers():
    print("Testing Header Normalization...")
    assert normalize_header("Item Name") == "name"
    assert normalize_header("Ingredients") == "name"
    assert normalize_header("Ingredints") == "name"
    assert normalize_header("Description") == "name"
    assert normalize_header("Product Name (required)") == "name"
    assert normalize_header("Name*") == "name"
    assert normalize_header("Material") == "name"
    assert normalize_header("Current Stock") == "stock"
    assert normalize_header("Qty") == "stock"
    assert normalize_header("Qunatity") == "stock"
    assert normalize_header("Quantiy") == "stock"
    assert normalize_header("Quantity On Hand") == "stock"
    assert normalize_header("Unit Cost") == "unit_price"
    assert normalize_header("Unit Price") == "unit_price"
    assert normalize_header("Price Per Unit") == "unit_price"
    assert normalize_header("Unti Price") == "unit_price"
    assert normalize_header("Price ($)") == "total_price"
    assert normalize_header("Total") == "total_price"
    assert normalize_header("Amount") == "total_price"
    assert normalize_header("Rate") == "unit_price"
    assert normalize_header("UOM") == "uom"
    assert normalize_header("Minimum Quantity") == "min_stock"
    assert normalize_header("Reorder Level") == "min_stock"
    assert normalize_header("Par Level") == "min_stock"
    assert normalize_header("Expiry Date") == "expiry_date"
    assert normalize_header("Best Before") == "expiry_date"
    assert normalize_header("Category Name") == "category"
    assert normalize_header("Vendor") == "supplier"
    print("[PASS] Header Normalization Tests Passed!")

def test_units():
    print("Testing Unit Normalization...")
    assert normalize_unit("Kg") == "kg"
    assert normalize_unit("kgs") == "kg"
    assert normalize_unit("g") == "g"
    assert normalize_unit("gm") == "g"
    assert normalize_unit("Pc") == "pcs"
    assert normalize_unit("Pcs") == "pcs"
    assert normalize_unit("Piece") == "pcs"
    assert normalize_unit("L") == "l"
    assert normalize_unit("Ltr") == "l"
    assert normalize_unit("ml") == "ml"
    assert normalize_unit("", "Weight") == "kg"
    assert normalize_unit("", "Piece") == "pcs"
    assert normalize_unit("", "Volume") == "l"
    assert normalize_unit("10", "") == "pcs"
    assert normalize_unit("10.5", "Weight") == "kg"
    assert normalize_unit("", "") == "pcs"
    print("[PASS] Unit Normalization Tests Passed!")

def test_floats():
    print("Testing Float Parsing...")
    assert parse_float("1250.50") == 1250.50
    assert parse_float("1,250.50") == 1250.50
    assert parse_float("50.00") == 50.00
    assert parse_float("1.500,50") == 1500.50
    assert parse_float("25.5 kg") == 25.5
    assert parse_float("1,500") == 1500.0
    assert parse_float("-") == 0.0
    assert parse_float(None) == 0.0
    print("[PASS] Float Parsing Tests Passed!")

def test_dates():
    print("Testing Date Parsing...")
    assert parse_date("2026-12-31") == date(2026, 12, 31)
    assert parse_date("31-12-2026") == date(2026, 12, 31)
    assert parse_date("31/12/2026") == date(2026, 12, 31)
    assert parse_date("2026-07-31T14:20:00.000Z") == date(2026, 7, 31)
    assert parse_date("2026-7-5") == date(2026, 7, 5)
    assert parse_date("45500") == date(2024, 7, 27) # Excel date serial
    assert parse_date("N/A") is None
    print("[PASS] Date Parsing Tests Passed!")

def test_decoding():
    print("Testing Decoding...")
    assert decode_bytes(b"\xef\xbb\xbfItem,Stock\nCoffee,10") == "Item,Stock\nCoffee,10"
    assert decode_bytes("Item,Stock\nCoffee,10".encode("utf-16-le")) == "Item,Stock\nCoffee,10"
    assert decode_bytes("Item,Stock\nCoffee,10".encode("utf-16")) == "Item,Stock\nCoffee,10"
    assert decode_bytes("Item,Stock\nCoffee,10".encode("cp1252")) == "Item,Stock\nCoffee,10"
    print("[PASS] Decoding Tests Passed!")

if __name__ == "__main__":
    test_headers()
    test_units()
    test_floats()
    test_dates()
    test_decoding()
    print("\nALL UNIT TESTS PASSED SUCCESSFULLY!")

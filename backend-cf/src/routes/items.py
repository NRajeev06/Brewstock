from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from typing import Optional
from database import get_db
from security import require_account, require_owner, get_owner_cafe_id
import models, schemas
import csv
import io
from datetime import datetime
from decimal import Decimal
from billing import money, inventory_value

router = APIRouter(prefix="/items", tags=["Items"])


def enrich_item(item: models.Item) -> schemas.ItemOut:
    """Add computed fields like is_low_stock."""
    data = schemas.ItemOut.model_validate(item)
    data.is_low_stock = item.stock <= item.min_stock
    data.inventory_value = float(inventory_value(item))
    return data


@router.get("/", response_model=list[schemas.ItemOut])
async def get_all_items(
    cafe_id: int = 1,
    category_id: Optional[int] = None,
    low_stock_only: bool = False,
    db: Session = Depends(get_db),
    owner: dict = Depends(require_account),
):
    cafe_id = get_owner_cafe_id(owner)
    query = (
        db.query(models.Item)
        .options(joinedload(models.Item.category), joinedload(models.Item.supplier))
        .filter(models.Item.cafe_id == cafe_id)
    )

    if category_id:
        query = query.filter(models.Item.category_id == category_id)

    items = query.order_by(models.Item.name).all()

    if low_stock_only:
        items = [i for i in items if i.stock <= i.min_stock]

    return [enrich_item(i) for i in items]


@router.get("/{item_id}", response_model=schemas.ItemOut)
async def get_item(item_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    item = (
        db.query(models.Item)
        .options(joinedload(models.Item.category), joinedload(models.Item.supplier))
        .filter(models.Item.id == item_id, models.Item.cafe_id == cafe_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return enrich_item(item)


@router.post("/", response_model=schemas.ItemOut, status_code=201)
async def create_item(payload: schemas.ItemCreate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    data = payload.model_dump()
    data["unit_price"] = float(money(payload.unit_price))
    data["cafe_id"] = get_owner_cafe_id(owner)
    item = models.Item(**data)
    db.add(item)
    db.commit()
    db.refresh(item)
    return enrich_item(item)


@router.patch("/{item_id}", response_model=schemas.ItemOut)
async def update_item(item_id: int, payload: schemas.ItemUpdate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    item = (
        db.query(models.Item)
        .options(joinedload(models.Item.category), joinedload(models.Item.supplier))
        .filter(models.Item.id == item_id, models.Item.cafe_id == cafe_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, field, float(money(value)) if field == "unit_price" and value is not None else value)

    db.commit()
    db.refresh(item)
    return enrich_item(item)


@router.delete("/clear-all", status_code=200)
async def clear_all_items(cafe_id: int = 1, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    items = db.query(models.Item).filter(models.Item.cafe_id == cafe_id).all()
    if not items:
        return {"message": "No inventory items to delete", "deleted": 0}

    item_ids = [i.id for i in items]
    db.query(models.StockLog).filter(models.StockLog.item_id.in_(item_ids)).delete(synchronize_session=False)
    db.query(models.MenuItemIngredient).filter(models.MenuItemIngredient.inventory_item_id.in_(item_ids)).delete(synchronize_session=False)
    deleted_count = db.query(models.Item).filter(models.Item.cafe_id == cafe_id).delete(synchronize_session=False)
    db.commit()
    return {"message": f"Successfully deleted {deleted_count} inventory items", "deleted": deleted_count}


@router.delete("/{item_id}", status_code=204)
async def delete_item(item_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    item = (
        db.query(models.Item)
        .options(joinedload(models.Item.category), joinedload(models.Item.supplier))
        .filter(models.Item.id == item_id, models.Item.cafe_id == cafe_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(item)
    db.commit()


import re
import json
import math
from difflib import SequenceMatcher
from datetime import datetime, date
import openpyxl


def decode_bytes(contents: bytes) -> str:
    if contents.startswith(b"\xfe\xff") or contents.startswith(b"\xff\xfe"):
        return contents.decode("utf-16").lstrip("\ufeff")
    if contents.startswith(b"\xef\xbb\xbf"):
        return contents.decode("utf-8-sig")

    if b"\x00" in contents[:200]:
        try:
            return contents.decode("utf-16").lstrip("\ufeff")
        except UnicodeDecodeError:
            try:
                return contents.decode("utf-16-le").lstrip("\ufeff")
            except UnicodeDecodeError:
                pass

    try:
        return contents.decode("utf-8")
    except UnicodeDecodeError:
        pass

    try:
        return contents.decode("cp1252")
    except UnicodeDecodeError:
        return contents.decode("latin-1", errors="replace").replace("\x00", "").lstrip("\ufeff")


VALID_IMPORT_FIELDS = {
    "name", "category", "uom", "unit", "stock",
    "min_stock", "unit_price", "total_price", "expiry_date", "supplier"
}

ALIAS_GROUPS = [
    ("name", {
        "ingredients", "ingredient", "ingredient_name", "item_name", "item",
        "product", "product_name", "name", "title", "items", "description",
        "item_description", "material", "material_name", "raw_material",
        "particulars", "details", "article"
    }),
    ("min_stock", {
        "min_stock", "min_stock_level", "min", "minimum", "minimum_stock",
        "reorder_level", "par_level", "min_qty", "alert_level", "safety_stock",
        "threshold", "minimum_quantity", "reorder_qty"
    }),
    ("stock", {
        "quantity", "qunatity", "qty", "stock", "current_stock", "stock_level",
        "count", "current_stock_level", "stock_quantity", "opening_stock",
        "in_stock", "available", "qty_on_hand", "quantity_on_hand"
    }),
    ("unit_price", {
        "unit_price", "price_per_unit", "rate", "unit_cost", "cost_per_unit",
        "price_unit"
    }),
    ("total_price", {
        "price", "total", "amount", "total_price", "total_amount", "cost",
        "cost_price"
    }),
    ("uom", {
        "uom", "unit_of_measure", "measure_type", "measurement_type"
    }),
    ("unit", {
        "unit", "units", "measurement", "measure", "pack", "size"
    }),
    ("expiry_date", {
        "expiry_date", "expiry", "expiration_date", "exp_date", "exp",
        "best_before", "expiration"
    }),
    ("category", {
        "category", "category_name", "cat", "group", "classification",
        "department", "type"
    }),
    ("supplier", {
        "supplier", "supplier_name", "vendor", "vendor_name", "source",
        "distributor", "provider"
    }),
]

_ALL_ALIAS_PAIRS = [
    (target, alias.replace("_", " "))
    for target, aliases in ALIAS_GROUPS
    for alias in aliases
]


def normalize_header(h: str) -> str:
    if not h:
        return ""
    h_str = str(h).strip().strip('"').strip("'").strip().lstrip("\ufeff").lower()
    if not h_str:
        return ""

    # Strip text inside parentheses/brackets e.g., "Item Name (req)" -> "item name", "Qty (kg)" -> "qty"
    h_no_parens = re.sub(r"[\(\[\{].*?[\)\]\}]", "", h_str).strip()

    cleaned = re.sub(r"[\s\-\/\:\;\,\.\(\)\[\]\{\}\*\#\?\!]+", "_", h_no_parens).strip("_")
    cleaned_simple = re.sub(r"[^a-z0-9_]", "", cleaned)
    cleaned_space = cleaned_simple.replace("_", " ").strip()

    for target, aliases in ALIAS_GROUPS:
        if cleaned in aliases or cleaned_simple in aliases or h_no_parens in aliases:
            return target

    # Fuzzy match for header typos (e.g. "Qunatity", "Ingredints", "Unti Price")
    if len(cleaned_space) >= 3:
        best_target = ""
        best_score = 0.0
        for target, alias_space in _ALL_ALIAS_PAIRS:
            if len(alias_space) < 3:
                continue
            score = SequenceMatcher(None, cleaned_space, alias_space).ratio()
            if score > best_score:
                best_score = score
                best_target = target
        if best_score >= 0.80:
            return best_target

    # Keyword search fallback for compound header names
    tokens = set(re.findall(r"[a-z0-9]+", h_no_parens))
    if tokens & {"name", "item", "product", "material", "ingredient", "ingredients", "title", "description"}:
        return "name"
    if tokens & {"min", "minimum", "reorder", "threshold", "par"}:
        return "min_stock"
    if tokens & {"stock", "qty", "quantity", "qunatity", "count", "available"}:
        return "stock"
    if ("unit" in tokens or "per" in tokens) and tokens & {"price", "cost", "rate"}:
        return "unit_price"
    if "rate" in tokens:
        return "unit_price"
    if tokens & {"price", "cost", "amount", "total"}:
        return "total_price"
    if "uom" in tokens:
        return "uom"
    if tokens & {"unit", "units", "measure", "measurement"}:
        return "unit"
    if tokens & {"expiry", "exp", "expiration"}:
        return "expiry_date"
    if tokens & {"category", "cat", "group", "department"}:
        return "category"
    if tokens & {"supplier", "vendor", "distributor"}:
        return "supplier"

    return cleaned_simple


def is_purely_numeric(val: str) -> bool:
    if val is None:
        return False
    s = str(val).strip()
    if not s:
        return False
    s_clean = s.replace(",", "").replace(" ", "")
    return bool(re.fullmatch(r"[-+]?(?:\d+\.?\d*|\.\d+)", s_clean))


UNIT_NORMALIZATION_MAP = {
    "kg": "kg", "kgs": "kg", "kilo": "kg", "kilos": "kg",
    "kilogram": "kg", "kilograms": "kg",
    "g": "g", "gm": "g", "gms": "g", "gram": "g", "grams": "g",
    "pc": "pcs", "pcs": "pcs", "piece": "pcs", "pieces": "pcs",
    "nos": "pcs", "no": "pcs", "ea": "pcs", "each": "pcs",
    "l": "l", "ltr": "l", "ltrs": "l", "liter": "l", "liters": "l",
    "litre": "l", "litres": "l",
    "ml": "ml", "milliliter": "ml", "milliliters": "ml",
    "millilitre": "ml", "millilitres": "ml",
}

UOM_FALLBACK_MAP = {
    "weight": "kg", "wt": "kg",
    "piece": "pcs", "pieces": "pcs", "count": "pcs", "unit": "pcs", "units": "pcs", "nos": "pcs",
    "volume": "l", "vol": "l", "liquid": "l",
}

KNOWN_SHORT_UNIT_TOKENS = set(UNIT_NORMALIZATION_MAP.keys()) | {
    "box", "boxes", "bag", "bags", "bottle", "bottles", "pkt", "pkts",
    "pack", "packs", "tin", "tins", "can", "cans", "jar", "jars",
    "dozen", "dz", "sachet", "sachets", "btl"
}


def normalize_unit(raw_unit: str, raw_uom: str = "") -> str:
    """Normalize unit text; fall back to UOM; never store numeric values; default to 'pcs'."""
    invalid_tokens = {"", "-", "n/a", "na", "none", "null", "undefined"}

    if raw_unit is not None:
        u_raw = str(raw_unit).strip()
        if u_raw.lower() not in invalid_tokens and not is_purely_numeric(u_raw):
            u_clean = u_raw.lower().rstrip(".")
            if u_clean in UNIT_NORMALIZATION_MAP:
                return UNIT_NORMALIZATION_MAP[u_clean]
            if u_clean in UOM_FALLBACK_MAP:
                return UOM_FALLBACK_MAP[u_clean]
            return u_clean

    if raw_uom is not None:
        m_raw = str(raw_uom).strip()
        if m_raw.lower() not in invalid_tokens and not is_purely_numeric(m_raw):
            m_clean = m_raw.lower().rstrip(".")
            if m_clean in UOM_FALLBACK_MAP:
                return UOM_FALLBACK_MAP[m_clean]
            if m_clean in UNIT_NORMALIZATION_MAP:
                return UNIT_NORMALIZATION_MAP[m_clean]
            return m_clean

    return "pcs"


def parse_float(val, default=0.0) -> float:
    if val is None or val == "":
        return default
    if isinstance(val, (int, float)):
        fval = float(val)
        return fval if math.isfinite(fval) else default
    val_str = str(val).strip()
    if not val_str:
        return default

    # Strip currency symbols, common currency prefixes, and whitespace
    val_str = re.sub(r"[₹$€£¥]", "", val_str)
    val_str = re.sub(r"^(?:rs\.?|inr)\s*", "", val_str, flags=re.IGNORECASE).strip()
    val_str = val_str.replace(" ", "")
    if not val_str:
        return default

    if "," in val_str and "." in val_str:
        if val_str.rfind(",") > val_str.rfind("."):
            val_str = val_str.replace(".", "").replace(",", ".")
        else:
            val_str = val_str.replace(",", "")
    elif "," in val_str and "." not in val_str:
        parts = val_str.split(",")
        if len(parts) == 2 and len(parts[1]) != 3:
            val_str = val_str.replace(",", ".")
        else:
            val_str = val_str.replace(",", "")

    match = re.search(r"[-+]?\d*\.?\d+", val_str)
    if match:
        try:
            fval = float(match.group(0))
            return fval if math.isfinite(fval) else default
        except ValueError:
            return default
    return default


def parse_date(date_str: str):
    if not date_str:
        return None
    date_str = str(date_str).strip()
    if not date_str or date_str.lower() in ("n/a", "none", "null", "-", "undefined"):
        return None

    date_str = re.split(r"[\sT]", date_str)[0]

    try:
        num = float(date_str)
        if 30000 <= num <= 60000:
            from datetime import timedelta, date as dt_date
            return dt_date(1899, 12, 30) + timedelta(days=int(num))
    except ValueError:
        pass

    for fmt in (
        "%Y-%m-%d", "%d-%m-%Y", "%m/%d/%Y", "%d/%m/%Y", "%Y/%m/%d",
        "%d.%m.%Y", "%Y.%m.%d", "%b %d, %Y", "%d %b %Y",
        "%d/%m/%y", "%m/%d/%y"
    ):
        try:
            return datetime.strptime(date_str, fmt).date()
        except ValueError:
            continue

    m = re.match(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$", date_str)
    if m:
        try:
            return datetime(int(m.group(1)), int(m.group(2)), int(m.group(3))).date()
        except ValueError:
            pass

    m = re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$", date_str)
    if m:
        try:
            return datetime(int(m.group(3)), int(m.group(2)), int(m.group(1))).date()
        except ValueError:
            pass

    return None


def _col_letter(idx: int) -> str:
    result = ""
    n = idx + 1
    while n > 0:
        n, rem = divmod(n - 1, 26)
        result = chr(65 + rem) + result
    return result


def parse_uploaded_table(contents: bytes, filename: str) -> list[list[str]]:
    fname = (filename or "").lower()
    is_xlsx = fname.endswith((".xlsx", ".xlsm")) or contents[:4] == b"PK\x03\x04"
    is_xls = (fname.endswith(".xls") and not is_xlsx) or contents[:4] == b"\xd0\xcf\x11\xe0"

    if is_xls:
        raise HTTPException(
            status_code=400,
            detail="Legacy .xls files are not supported. Please save as .xlsx or .csv and re-upload."
        )

    rows: list[list[str]] = []
    if is_xlsx:
        wb = openpyxl.load_workbook(io.BytesIO(contents), read_only=True, data_only=True)
        try:
            ws = wb.active
            for raw_row in ws.iter_rows(values_only=True):
                formatted = []
                for cell in raw_row:
                    if cell is None:
                        formatted.append("")
                    elif isinstance(cell, (datetime, date)):
                        formatted.append(cell.strftime("%Y-%m-%d"))
                    elif isinstance(cell, bool):
                        formatted.append(str(cell))
                    elif isinstance(cell, float):
                        formatted.append(str(int(cell)) if cell.is_integer() else str(cell))
                    else:
                        formatted.append(str(cell).strip())
                if any(c.strip() for c in formatted):
                    rows.append(formatted)
        finally:
            wb.close()
        if not rows:
            raise HTTPException(status_code=400, detail="Excel file contains no valid rows")
    else:
        decoded = decode_bytes(contents)
        lines = [line for line in decoded.splitlines() if line.strip()]
        if not lines:
            raise HTTPException(status_code=400, detail="CSV file is empty")

        cleaned_text = "\n".join(lines)
        sample = "\n".join(lines[:10])

        delimiter = ","
        try:
            dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
            delimiter = dialect.delimiter
        except Exception:
            if ";" in sample and sample.count(";") > sample.count(","):
                delimiter = ";"
            elif "\t" in sample and sample.count("\t") > sample.count(","):
                delimiter = "\t"
            elif "|" in sample and sample.count("|") > sample.count(","):
                delimiter = "|"

        buffer = io.StringIO(cleaned_text)
        reader = csv.reader(buffer, delimiter=delimiter)
        rows = [[c.strip() if c else "" for c in r] for r in reader if any(cell.strip() for cell in r)]
        if not rows:
            raise HTTPException(status_code=400, detail="CSV file contains no valid rows")

    max_cols = max(len(r) for r in rows)
    return [r + [""] * (max_cols - len(r)) for r in rows]


def _is_unit_like_column(data_rows: list[list[str]], col_idx: int) -> bool:
    sample_vals = [
        str(r[col_idx]).strip()
        for r in data_rows[:50]
        if col_idx < len(r) and str(r[col_idx]).strip()
    ]
    if not sample_vals:
        return False

    short_non_numeric = 0
    known_unit_hits = 0
    for val in sample_vals:
        if is_purely_numeric(val):
            continue
        if len(val) <= 15:
            short_non_numeric += 1
            if val.lower().rstrip(".") in KNOWN_SHORT_UNIT_TOKENS:
                known_unit_hits += 1

    return (
        known_unit_hits >= 1
        or short_non_numeric / len(sample_vals) >= 0.7
    )


def detect_columns(
    rows: list[list[str]],
    mapping_override: Optional[dict] = None
):
    notices: list[str] = []
    num_cols = len(rows[0])

    r0_norm = [normalize_header(h) for h in rows[0]]
    r0_known = [n for n in r0_norm if n in VALID_IMPORT_FIELDS]

    has_header = True
    header_row_idx = 0
    if "name" in r0_norm or len(r0_known) >= 2:
        header_row_idx = 0
        raw_headers = rows[0]
        data_rows = rows[1:]
    elif len(rows) > 1:
        r1_norm = [normalize_header(h) for h in rows[1]]
        r1_known = [n for n in r1_norm if n in VALID_IMPORT_FIELDS]
        if "name" in r1_norm or len(r1_known) >= 2:
            header_row_idx = 1
            raw_headers = rows[1]
            data_rows = rows[2:]
        else:
            has_header = False
            raw_headers = [f"Column {_col_letter(i)}" for i in range(num_cols)]
            data_rows = rows
    else:
        has_header = False
        raw_headers = [f"Column {_col_letter(i)}" for i in range(num_cols)]
        data_rows = rows

    col_to_field: dict[int, str] = {}
    field_to_col: dict[str, int] = {}

    if mapping_override is not None:
        for k, field in mapping_override.items():
            try:
                idx = int(k)
            except (TypeError, ValueError):
                continue
            if 0 <= idx < num_cols and field in VALID_IMPORT_FIELDS and field not in field_to_col:
                col_to_field[idx] = field
                field_to_col[field] = idx
    elif has_header:
        norm_headers = [normalize_header(h) for h in raw_headers]
        for idx, norm in enumerate(norm_headers):
            if norm in VALID_IMPORT_FIELDS and norm not in field_to_col:
                col_to_field[idx] = norm
                field_to_col[norm] = idx

        # Handle blank-header column right after UOM containing short unit text (e.g. Kg, g, Pc, L, ml)
        uom_idx = field_to_col.get("uom")
        if uom_idx is not None and (uom_idx + 1) < num_cols:
            next_idx = uom_idx + 1
            if not str(raw_headers[next_idx]).strip() and next_idx not in col_to_field:
                if _is_unit_like_column(data_rows, next_idx):
                    # Prefer this explicit unit column if unit wasn't mapped or only weakly inferred
                    old_unit_idx = field_to_col.get("unit")
                    if old_unit_idx is not None and old_unit_idx in col_to_field:
                        del col_to_field[old_unit_idx]
                    col_to_field[next_idx] = "unit"
                    field_to_col["unit"] = next_idx
                    notices.append(
                        f"Detected blank header column {_col_letter(next_idx)} after 'UOM' as Unit."
                    )
    else:
        default_order = ["name", "stock", "unit_price", "unit"]
        for idx, field in enumerate(default_order):
            if idx < num_cols:
                col_to_field[idx] = field
                field_to_col[field] = idx

    return {
        "has_header": has_header,
        "header_row_idx": header_row_idx,
        "raw_headers": raw_headers,
        "data_rows": data_rows,
        "col_to_field": col_to_field,
        "field_to_col": field_to_col,
        "notices": notices,
    }


def _parse_mapping_param(mapping: Optional[str]) -> Optional[dict]:
    if not mapping:
        return None
    try:
        parsed = json.loads(mapping)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid column mapping format")
    return None


def _build_parsed_rows(
    data_rows: list[list[str]],
    field_to_col: dict[str, int],
    existing_items: dict[str, models.Item],
    header_row_idx: int,
    has_header: bool
):
    min_stock_present = "min_stock" in field_to_col
    min_stock_default_applied = not min_stock_present
    parsed_rows = []
    create_count = 0
    update_count = 0
    skipped_count = 0
    seen_names: set[str] = set()

    def get_val(row: list[str], key: str) -> str:
        idx = field_to_col.get(key)
        if idx is not None and 0 <= idx < len(row):
            return str(row[idx]).strip() if row[idx] is not None else ""
        return ""

    for i, row in enumerate(data_rows):
        file_row_num = (header_row_idx + 2 + i) if has_header else (i + 1)
        raw_name = get_val(row, "name")
        name = re.sub(r"\s+", " ", raw_name).strip()
        if not name:
            skipped_count += 1
            parsed_rows.append({
                "row_number": file_row_num,
                "name": "",
                "category": get_val(row, "category"),
                "unit": "",
                "stock": 0.0,
                "min_stock": 0.0,
                "min_stock_defaulted": False,
                "unit_price": 0.0,
                "price_source": "none",
                "supplier": get_val(row, "supplier"),
                "expiry_date": None,
                "action": "skip",
                "reason": "Missing item name"
            })
            continue

        unit = normalize_unit(get_val(row, "unit"), get_val(row, "uom"))
        stock_val = parse_float(get_val(row, "stock"), 0.0)
        if min_stock_present:
            min_stock_val = parse_float(get_val(row, "min_stock"), 0.0)
            min_stock_defaulted = False
        else:
            min_stock_val = round(stock_val * 0.20, 2)
            min_stock_defaulted = True

        raw_unit_price = get_val(row, "unit_price")
        raw_total_price = get_val(row, "total_price")
        empty_markers = ("", "-", "n/a", "na", "none", "null")

        if raw_unit_price.lower() not in empty_markers:
            unit_price_val = parse_float(raw_unit_price, 0.0)
            price_source = "unit_price"
        elif raw_total_price.lower() not in empty_markers:
            total_price_val = parse_float(raw_total_price, 0.0)
            if stock_val > 0:
                unit_price_val = float(money(Decimal(str(total_price_val)) / Decimal(str(stock_val))))
                price_source = "calculated"
            else:
                unit_price_val = 0.0
                price_source = "none"
        else:
            unit_price_val = 0.0
            price_source = "none"

        expiry_date_val = parse_date(get_val(row, "expiry_date"))
        category_name = get_val(row, "category")
        supplier_name = get_val(row, "supplier")

        item_key = name.lower()
        if item_key in existing_items or item_key in seen_names:
            action = "update"
            update_count += 1
        else:
            action = "create"
            create_count += 1
            seen_names.add(item_key)

        parsed_rows.append({
            "row_number": file_row_num,
            "name": name,
            "category": category_name,
            "unit": unit,
            "stock": stock_val,
            "min_stock": min_stock_val,
            "min_stock_defaulted": min_stock_defaulted,
            "unit_price": float(money(unit_price_val)),
            "price_source": price_source,
            "supplier": supplier_name,
            "expiry_date": expiry_date_val,
            "action": action,
            "reason": None
        })

    return {
        "rows": parsed_rows,
        "create_count": create_count,
        "update_count": update_count,
        "skipped_count": skipped_count,
        "min_stock_default_applied": min_stock_default_applied,
    }


def cleanup_numeric_units(db: Session) -> int:
    """One-time cleanup: items whose unit is purely numeric get unit='pcs' and stock=that number."""
    items = db.query(models.Item).all()
    fixed = 0
    for item in items:
        unit_str = (item.unit or "").strip()
        if is_purely_numeric(unit_str):
            item.stock = parse_float(unit_str, 0.0)
            item.unit = "pcs"
            fixed += 1
    if fixed:
        db.commit()
    return fixed


@router.post("/import/preview", status_code=200)
async def preview_import_items(
    cafe_id: int = 1,
    file: UploadFile = File(...),
    mapping: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    owner: dict = Depends(require_owner),
):
    cafe_id = get_owner_cafe_id(owner)
    try:
        contents = file.file.read()
        rows = parse_uploaded_table(contents, file.filename or "")
        mapping_override = _parse_mapping_param(mapping)
        detected = detect_columns(rows, mapping_override)

        existing_items = {
            i.name.lower().strip(): i
            for i in db.query(models.Item).filter(models.Item.cafe_id == cafe_id).all()
        }

        notices = list(detected["notices"])
        field_to_col = detected["field_to_col"]
        if "name" not in field_to_col:
            notices.append("No column is mapped to Item Name. Select the Name column in the mapping dropdowns.")

        parsed = _build_parsed_rows(
            detected["data_rows"],
            field_to_col,
            existing_items,
            detected["header_row_idx"],
            detected["has_header"],
        )

        if parsed["min_stock_default_applied"]:
            notices.append("Min Stock column not found — defaulting Min Stock to 20% of imported quantity.")

        columns_info = []
        for idx, header in enumerate(detected["raw_headers"]):
            samples = [
                str(r[idx]).strip()
                for r in detected["data_rows"][:3]
                if idx < len(r) and str(r[idx]).strip()
            ]
            columns_info.append({
                "index": idx,
                "col_letter": _col_letter(idx),
                "header": header,
                "sample_values": samples,
                "mapped_to": detected["col_to_field"].get(idx, "")
            })

        preview_rows = [
            {
                **r,
                "expiry_date": r["expiry_date"].isoformat() if r["expiry_date"] else None
            }
            for r in parsed["rows"][:10]
        ]

        return {
            "filename": file.filename or "upload",
            "has_header": detected["has_header"],
            "columns": columns_info,
            "mapping": {str(k): v for k, v in detected["col_to_field"].items()},
            "preview_rows": preview_rows,
            "total_rows": len(detected["data_rows"]),
            "create_count": parsed["create_count"],
            "update_count": parsed["update_count"],
            "skipped_count": parsed["skipped_count"],
            "min_stock_default_applied": parsed["min_stock_default_applied"],
            "notices": notices,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Preview failed: {str(e)}")


@router.post("/import", status_code=200)
async def import_items(
    cafe_id: int = 1,
    file: UploadFile = File(...),
    mapping: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    owner: dict = Depends(require_owner),
):
    cafe_id = get_owner_cafe_id(owner)
    try:
        contents = file.file.read()
        rows = parse_uploaded_table(contents, file.filename or "")
        mapping_override = _parse_mapping_param(mapping)
        detected = detect_columns(rows, mapping_override)
        field_to_col = detected["field_to_col"]

        if "name" not in field_to_col:
            raise HTTPException(
                status_code=400,
                detail="No column mapped to Item Name. Please check your headers or column mapping."
            )

        existing_categories = {
            c.name.lower().strip(): c.id
            for c in db.query(models.Category).filter(models.Category.cafe_id == cafe_id).all()
        }
        existing_suppliers = {
            s.name.lower().strip(): s.id
            for s in db.query(models.Supplier).filter(models.Supplier.cafe_id == cafe_id).all()
        }
        existing_items = {
            i.name.lower().strip(): i
            for i in db.query(models.Item).filter(models.Item.cafe_id == cafe_id).all()
        }

        parsed = _build_parsed_rows(
            detected["data_rows"],
            field_to_col,
            existing_items,
            detected["header_row_idx"],
            detected["has_header"],
        )

        imported_count = 0
        updated_count = 0
        skipped_count = 0
        created_items: list[str] = []
        updated_items: list[str] = []
        skipped_details: list[dict] = []
        warnings = list(detected["notices"])

        if parsed["min_stock_default_applied"]:
            warnings.append("Min Stock column was missing — defaulted Min Stock to 20% of imported quantity.")

        for row_data in parsed["rows"]:
            if row_data["action"] == "skip":
                skipped_count += 1
                skipped_details.append({
                    "row": row_data["row_number"],
                    "name": row_data["name"],
                    "reason": row_data["reason"] or "Skipped"
                })
                continue

            name = row_data["name"]
            category_name = row_data["category"]
            category_id_val = None
            if category_name:
                cat_key = category_name.lower().strip()
                if cat_key in existing_categories:
                    category_id_val = existing_categories[cat_key]
                else:
                    new_cat = models.Category(cafe_id=cafe_id, name=category_name.strip())
                    db.add(new_cat)
                    db.flush()
                    existing_categories[cat_key] = new_cat.id
                    category_id_val = new_cat.id

            supplier_name = row_data["supplier"]
            supplier_id_val = None
            if supplier_name:
                sup_key = supplier_name.lower().strip()
                if sup_key in existing_suppliers:
                    supplier_id_val = existing_suppliers[sup_key]
                else:
                    new_sup = models.Supplier(cafe_id=cafe_id, name=supplier_name.strip())
                    db.add(new_sup)
                    db.flush()
                    existing_suppliers[sup_key] = new_sup.id
                    supplier_id_val = new_sup.id

            item_key = name.lower()
            if item_key in existing_items:
                item = existing_items[item_key]
                item.unit = row_data["unit"]
                item.stock = row_data["stock"]
                item.min_stock = row_data["min_stock"]
                item.unit_price = row_data["unit_price"]
                if row_data["expiry_date"] is not None:
                    item.expiry_date = row_data["expiry_date"]
                if category_id_val is not None:
                    item.category_id = category_id_val
                if supplier_id_val is not None:
                    item.supplier_id = supplier_id_val
                updated_count += 1
                updated_items.append(name)
            else:
                item = models.Item(
                    cafe_id=cafe_id,
                    category_id=category_id_val,
                    supplier_id=supplier_id_val,
                    name=name,
                    unit=row_data["unit"],
                    stock=row_data["stock"],
                    min_stock=row_data["min_stock"],
                    unit_price=row_data["unit_price"],
                    expiry_date=row_data["expiry_date"]
                )
                db.add(item)
                existing_items[item_key] = item
                imported_count += 1
                created_items.append(name)

        db.commit()
        return {
            "imported": imported_count,
            "updated": updated_count,
            "skipped": skipped_count,
            "created_items": created_items,
            "updated_items": updated_items,
            "skipped_details": skipped_details,
            "min_stock_default_applied": parsed["min_stock_default_applied"],
            "notices": warnings,
            "warnings": warnings,
        }

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Import failed: {str(e)}")

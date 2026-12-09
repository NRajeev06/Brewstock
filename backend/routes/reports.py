from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from database import get_db
from security import require_owner, get_owner_cafe_id
from io import StringIO
import csv, schemas, models

router = APIRouter(prefix="/reports", tags=["Reports"])


@router.get("/dashboard", response_model=schemas.DashboardStats)
def get_dashboard(cafe_id: int = 1, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    items = (
        db.query(models.Item)
        .options(joinedload(models.Item.category), joinedload(models.Item.supplier))
        .filter(models.Item.cafe_id == cafe_id)
        .all()
    )

    low_stock = [i for i in items if i.stock <= i.min_stock]
    total_value = sum(i.stock * i.unit_price for i in items)
    cat_count = db.query(func.count(models.Category.id)).filter(
        models.Category.cafe_id == cafe_id
    ).scalar() or 0
    if cat_count == 0:
        menu_cat_count = db.query(func.count(models.MenuCategory.id)).filter(
            models.MenuCategory.cafe_id == cafe_id
        ).scalar() or 0
        item_cat_count = db.query(func.count(func.distinct(models.Item.category_id))).filter(
            models.Item.cafe_id == cafe_id
        ).scalar() or 0
        cat_count = max(menu_cat_count, item_cat_count)

    def enrich(item):
        d = schemas.ItemOut.model_validate(item)
        d.is_low_stock = True
        return d

    return schemas.DashboardStats(
        total_items=len(items),
        low_stock_count=len(low_stock),
        total_inventory_value=round(total_value, 2),
        total_categories=cat_count,
        low_stock_items=[enrich(i) for i in low_stock]
    )


@router.get("/export/csv")
def export_csv(cafe_id: int = 1, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    """Export full inventory as a downloadable CSV file."""
    cafe_id = get_owner_cafe_id(owner)
    items = (
        db.query(models.Item)
        .options(joinedload(models.Item.category), joinedload(models.Item.supplier))
        .filter(models.Item.cafe_id == cafe_id)
        .order_by(models.Item.name)
        .all()
    )

    output = StringIO()
    writer = csv.writer(output)

    # Header row
    writer.writerow([
        "Name", "Category", "Unit", "Current Stock",
        "Min Stock", "Unit Price", "Total Value",
        "Supplier", "Expiry Date", "Low Stock?"
    ])

    # Data rows
    for item in items:
        writer.writerow([
            item.name,
            item.category.name if item.category else "",
            item.unit,
            item.stock,
            item.min_stock,
            item.unit_price,
            round(item.stock * item.unit_price, 2),
            item.supplier.name if item.supplier else "",
            item.expiry_date or "",
            "YES" if item.stock <= item.min_stock else "NO"
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=inventory.csv"}
    )

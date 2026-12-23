from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Optional
from database import get_db
from security import require_account, get_owner_cafe_id
import models, schemas

router = APIRouter(prefix="/stock", tags=["Stock Log"])

VALID_TYPES = {"received", "used", "waste", "adjustment"}


@router.get("/", response_model=list[schemas.StockLogOut])
async def get_stock_logs(
    cafe_id: int = 1,
    item_id: Optional[int] = None,
    log_type: Optional[str] = None,
    limit: int = 50,
    db: Session = Depends(get_db),
    owner: dict = Depends(require_account),
):
    cafe_id = get_owner_cafe_id(owner)
    query = (
        db.query(models.StockLog)
        .join(models.Item)
        .filter(models.Item.cafe_id == cafe_id)
    )

    if item_id:
        query = query.filter(models.StockLog.item_id == item_id)
    if log_type:
        query = query.filter(models.StockLog.type == log_type)

    return query.order_by(models.StockLog.logged_at.desc()).limit(limit).all()


@router.post("/", response_model=schemas.StockLogOut, status_code=201)
async def log_stock_change(payload: schemas.StockLogCreate, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    if payload.type not in VALID_TYPES:
        raise HTTPException(status_code=400, detail=f"type must be one of {VALID_TYPES}")

    cafe_id = get_owner_cafe_id(owner)
    item = db.query(models.Item).filter(models.Item.id == payload.item_id, models.Item.cafe_id == cafe_id).with_for_update().first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    # Determine stock delta based on log type
    if payload.type == "received":
        delta = abs(payload.quantity)
    elif payload.type in ("used", "waste"):
        delta = -abs(payload.quantity)
    else:
        # adjustment: caller passes positive or negative quantity directly
        delta = payload.quantity

    # Guard against negative stock
    new_stock = item.stock + delta
    if new_stock < 0:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot reduce stock below 0. Current stock: {item.stock}"
        )

    # Update item stock
    item.stock = round(new_stock, 4)

    # Save log entry
    log = models.StockLog(
        item_id=payload.item_id,
        user_id=owner["user_id"],
        type=payload.type,
        quantity=delta,
        note=payload.note
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log

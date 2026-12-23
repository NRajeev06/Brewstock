from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from security import require_account, get_owner_cafe_id
import models, schemas

router = APIRouter(prefix="/tables", tags=["Tables"])

VALID_STATUSES = ["available", "occupied", "reserved"]


@router.get("/", response_model=list[schemas.TableOut])
async def get_tables(cafe_id: int = 1, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    return db.query(models.Table).filter(
        models.Table.cafe_id == cafe_id
    ).order_by(models.Table.name).all()


@router.post("/", response_model=schemas.TableOut, status_code=201)
async def create_table(payload: schemas.TableCreate, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    data = payload.model_dump()
    data["cafe_id"] = get_owner_cafe_id(owner)
    table = models.Table(**data)
    db.add(table)
    db.commit()
    db.refresh(table)
    return table


@router.patch("/{table_id}", response_model=schemas.TableOut)
async def update_table(table_id: int, payload: schemas.TableUpdate, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    table = db.query(models.Table).filter(models.Table.id == table_id, models.Table.cafe_id == cafe_id).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found")

    data = payload.model_dump(exclude_unset=True)
    if "status" in data and data["status"] not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Status must be one of {VALID_STATUSES}")

    for field, value in data.items():
        setattr(table, field, value)

    db.commit()
    db.refresh(table)
    return table


@router.delete("/{table_id}", status_code=204)
async def delete_table(table_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    table = db.query(models.Table).filter(models.Table.id == table_id, models.Table.cafe_id == cafe_id).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found")
    db.delete(table)
    db.commit()
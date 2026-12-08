from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
import models, schemas

router = APIRouter(prefix="/tables", tags=["Tables"])

VALID_STATUSES = ["available", "occupied", "reserved"]


@router.get("/", response_model=list[schemas.TableOut])
def get_tables(cafe_id: int, db: Session = Depends(get_db)):
    return db.query(models.Table).filter(
        models.Table.cafe_id == cafe_id
    ).order_by(models.Table.name).all()


@router.post("/", response_model=schemas.TableOut, status_code=201)
def create_table(payload: schemas.TableCreate, db: Session = Depends(get_db)):
    table = models.Table(**payload.model_dump())
    db.add(table)
    db.commit()
    db.refresh(table)
    return table


@router.patch("/{table_id}", response_model=schemas.TableOut)
def update_table(table_id: int, payload: schemas.TableUpdate, db: Session = Depends(get_db)):
    table = db.query(models.Table).filter(models.Table.id == table_id).first()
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
def delete_table(table_id: int, db: Session = Depends(get_db)):
    table = db.query(models.Table).filter(models.Table.id == table_id).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found")
    db.delete(table)
    db.commit()
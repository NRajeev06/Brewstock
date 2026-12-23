from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from security import require_owner, get_owner_cafe_id
import models, schemas

router = APIRouter(prefix="/suppliers", tags=["Suppliers"])


@router.get("/", response_model=list[schemas.SupplierOut])
async def get_suppliers(cafe_id: int = 1, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    return db.query(models.Supplier).filter(models.Supplier.cafe_id == cafe_id).all()


@router.post("/", response_model=schemas.SupplierOut, status_code=201)
async def create_supplier(payload: schemas.SupplierCreate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    data = payload.model_dump()
    data["cafe_id"] = get_owner_cafe_id(owner)
    supplier = models.Supplier(**data)
    db.add(supplier)
    db.commit()
    db.refresh(supplier)
    return supplier


@router.patch("/{supplier_id}", response_model=schemas.SupplierOut)
async def update_supplier(supplier_id: int, payload: schemas.SupplierCreate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    supplier = db.query(models.Supplier).filter(models.Supplier.id == supplier_id, models.Supplier.cafe_id == cafe_id).first()
    if not supplier:
        raise HTTPException(status_code=404, detail="Supplier not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        if field != "cafe_id":
            setattr(supplier, field, value)
    db.commit()
    db.refresh(supplier)
    return supplier


@router.delete("/{supplier_id}", status_code=204)
async def delete_supplier(supplier_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    supplier = db.query(models.Supplier).filter(models.Supplier.id == supplier_id, models.Supplier.cafe_id == cafe_id).first()
    if not supplier:
        raise HTTPException(status_code=404, detail="Supplier not found")
    db.delete(supplier)
    db.commit()

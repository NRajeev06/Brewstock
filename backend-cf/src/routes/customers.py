from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import or_
from database import get_db
from security import require_account, get_owner_cafe_id
import models, schemas

router = APIRouter(prefix="/customers", tags=["Customers"])


@router.get("/", response_model=list[schemas.CustomerOut])
async def get_customers(cafe_id: int = 1, query: str = None, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    q = db.query(models.Customer).filter(models.Customer.cafe_id == cafe_id)
    if query:
        search = f"%{query}%"
        q = q.filter(or_(models.Customer.name.ilike(search), models.Customer.phone.ilike(search)))
    return q.order_by(models.Customer.updated_at.desc()).all()


@router.get("/search", response_model=schemas.CustomerOut)
async def search_customer(cafe_id: int = 1, phone: str = Query(...), db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    customer = db.query(models.Customer).filter(
        models.Customer.cafe_id == cafe_id,
        models.Customer.phone == phone.strip()
    ).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    return customer


@router.post("/", response_model=schemas.CustomerOut, status_code=201)
async def create_customer(payload: schemas.CustomerCreate, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    existing = db.query(models.Customer).filter(
        models.Customer.cafe_id == cafe_id,
        models.Customer.phone == payload.phone.strip()
    ).first()

    if existing:
        existing.name = payload.name.strip()
        if payload.email:
            existing.email = payload.email.strip()
        db.commit()
        db.refresh(existing)
        return existing

    new_cust = models.Customer(
        cafe_id=cafe_id,
        name=payload.name.strip(),
        phone=payload.phone.strip(),
        email=payload.email.strip() if payload.email else None,
        loyalty_points=0,
        total_visits=0,
        total_spend=0.0
    )
    db.add(new_cust)
    db.commit()
    db.refresh(new_cust)
    return new_cust


@router.get("/{customer_id}", response_model=schemas.CustomerOut)
async def get_customer(customer_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    cust = db.query(models.Customer).filter(models.Customer.id == customer_id, models.Customer.cafe_id == cafe_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Customer not found")
    return cust

from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy.orm import Session

import models
from billing import current_charges
from database import get_db
from rate_limits import enforce
from security import require_owner

router = APIRouter(tags=["Taxes & charges"])
OrderType = Literal["dine_in", "takeaway"]


class ChargeIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    type: Literal["percentage", "flat"]
    value: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    applies_to: Literal["all", "dine_in", "takeaway"] = "all"
    active: bool = False

    @field_validator("name")
    @classmethod
    def trim_name(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Enter a charge name.")
        return value

    @model_validator(mode="after")
    def validate_rate(self):
        if self.type == "percentage" and self.value > 100:
            raise ValueError("Percentage cannot exceed 100.")
        return self


class ChargeOut(ChargeIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


@router.get("/charges/public", response_model=list[ChargeOut])
async def public_charges(request: Request, cafe_id: int, order_type: OrderType = "dine_in", db: Session = Depends(get_db)):
    await enforce(request, "public_menu", 240, 60)
    return current_charges(db, cafe_id, order_type)


@router.get("/charges/", response_model=list[ChargeOut])
async def list_charges(owner=Depends(require_owner), db: Session = Depends(get_db)):
    return db.query(models.Charge).filter_by(cafe_id=owner["cafe_id"]).order_by(models.Charge.id).all()


@router.post("/charges/", response_model=ChargeOut, status_code=201)
async def create_charge(payload: ChargeIn, owner=Depends(require_owner), db: Session = Depends(get_db)):
    cafe_id = owner["cafe_id"]
    db.query(models.Cafe.id).filter_by(id=cafe_id).with_for_update().one()
    if db.query(models.Charge).filter_by(cafe_id=cafe_id).count() >= 30:
        raise HTTPException(400, "A café can configure up to 30 charges.")
    row = models.Charge(cafe_id=cafe_id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@router.patch("/charges/{charge_id}", response_model=ChargeOut)
async def update_charge(charge_id: int, payload: ChargeIn, owner=Depends(require_owner), db: Session = Depends(get_db)):
    row = db.query(models.Charge).filter_by(id=charge_id, cafe_id=owner["cafe_id"]).first()
    if row is None:
        raise HTTPException(404, "Charge not found.")
    for key, value in payload.model_dump().items():
        setattr(row, key, value)
    db.commit()
    db.refresh(row)
    return row


@router.delete("/charges/{charge_id}", status_code=204)
async def delete_charge(charge_id: int, owner=Depends(require_owner), db: Session = Depends(get_db)):
    row = db.query(models.Charge).filter_by(id=charge_id, cafe_id=owner["cafe_id"]).first()
    if row is None:
        raise HTTPException(404, "Charge not found.")
    db.delete(row)
    db.commit()

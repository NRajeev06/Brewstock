from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload
from typing import Optional
from database import get_db
from security import require_owner, require_account, get_optional_owner, get_owner_cafe_id
from rate_limits import enforce
from billing import money
import os, models, schemas, qrcode, io

router = APIRouter(prefix="/menu", tags=["Menu"])


# ── Menu Categories ───────────────────────────────────────────
@router.get("/categories", response_model=list[schemas.MenuCategoryOut])
def get_categories(
    request: Request,
    cafe_id: int = 1,
    db: Session = Depends(get_db),
    owner: Optional[dict] = Depends(get_optional_owner),
):
    if owner is None:
        enforce(request, "public_menu", 60, 60)
    target_cafe_id = get_owner_cafe_id(owner) if owner is not None else cafe_id
    return db.query(models.MenuCategory).filter(
        models.MenuCategory.cafe_id == target_cafe_id
    ).order_by(models.MenuCategory.sort_order).all()


@router.post("/categories", response_model=schemas.MenuCategoryOut, status_code=201)
def create_category(payload: schemas.MenuCategoryCreate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    data = payload.model_dump()
    data["cafe_id"] = get_owner_cafe_id(owner)
    cat = models.MenuCategory(**data)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


@router.delete("/categories/{cat_id}", status_code=204)
def delete_category(cat_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    cat = db.query(models.MenuCategory).filter(models.MenuCategory.id == cat_id, models.MenuCategory.cafe_id == cafe_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")
    db.delete(cat)
    db.commit()


# ── Menu Items ────────────────────────────────────────────────
@router.get("/items", response_model=list[schemas.MenuItemOut])
def get_menu_items(
    request: Request,
    cafe_id: int = 1,
    db: Session = Depends(get_db),
    owner: Optional[dict] = Depends(get_optional_owner),
):
    if owner is None:
        enforce(request, "public_menu", 60, 60)
    target_cafe_id = get_owner_cafe_id(owner) if owner is not None else cafe_id
    return db.query(models.MenuItem).options(
        joinedload(models.MenuItem.ingredients),
        joinedload(models.MenuItem.category),
    ).filter(
        models.MenuItem.cafe_id == target_cafe_id
    ).order_by(models.MenuItem.category_id).all()


@router.get("/items/{item_id}", response_model=schemas.MenuItemOut)
def get_menu_item(item_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_account)):
    cafe_id = get_owner_cafe_id(owner)
    item = db.query(models.MenuItem).filter(models.MenuItem.id == item_id, models.MenuItem.cafe_id == cafe_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found")
    return item


@router.post("/items", response_model=schemas.MenuItemOut, status_code=201)
def create_menu_item(payload: schemas.MenuItemCreate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    ingredients = payload.ingredients
    item_data = payload.model_dump(exclude={"ingredients"})
    item_data["price"] = float(money(payload.price))
    item_data["cafe_id"] = cafe_id
    item = models.MenuItem(**item_data)
    db.add(item)
    db.flush()

    for ing in ingredients:
        inv_item = db.query(models.Item).filter(
            models.Item.id == ing.inventory_item_id,
            models.Item.cafe_id == cafe_id,
        ).first()
        if not inv_item:
            raise HTTPException(status_code=404, detail=f"Inventory item {ing.inventory_item_id} not found")
        db.add(models.MenuItemIngredient(
            menu_item_id=item.id,
            inventory_item_id=ing.inventory_item_id,
            quantity_used=ing.quantity_used
        ))

    db.commit()
    db.refresh(item)
    return item


@router.patch("/items/{item_id}", response_model=schemas.MenuItemOut)
def update_menu_item(item_id: int, payload: schemas.MenuItemUpdate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    item = db.query(models.MenuItem).filter(models.MenuItem.id == item_id, models.MenuItem.cafe_id == cafe_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found")

    for field, value in payload.model_dump(exclude={"ingredients"}, exclude_unset=True).items():
        setattr(item, field, float(money(value)) if field == "price" else value)

    # Replace ingredients
    db.query(models.MenuItemIngredient).filter(
        models.MenuItemIngredient.menu_item_id == item_id
    ).delete()

    for ing in payload.ingredients:
        inv_item = db.query(models.Item).filter(
            models.Item.id == ing.inventory_item_id,
            models.Item.cafe_id == cafe_id,
        ).first()
        if not inv_item:
            raise HTTPException(status_code=404, detail=f"Inventory item {ing.inventory_item_id} not found")
        db.add(models.MenuItemIngredient(
            menu_item_id=item_id,
            inventory_item_id=ing.inventory_item_id,
            quantity_used=ing.quantity_used
        ))

    db.commit()
    db.refresh(item)
    return item


@router.delete("/items/{item_id}", status_code=204)
def delete_menu_item(item_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    item = db.query(models.MenuItem).filter(models.MenuItem.id == item_id, models.MenuItem.cafe_id == cafe_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found")
    db.delete(item)
    db.commit()


# ── QR Code ───────────────────────────────────────────────────
def _build_menu_url(cafe_id: int) -> str:
    frontend_url = os.getenv("FRONTEND_URL", "http://localhost:5173").strip().rstrip("/")
    return f"{frontend_url}/menu/{cafe_id}"


@router.get("/qr/{cafe_id}/url")
def get_qr_url(cafe_id: int, request: Request):
    enforce(request, "public_menu", 60, 60)
    return {"url": _build_menu_url(cafe_id)}


@router.get("/qr/{cafe_id}")
def get_qr_code(cafe_id: int, request: Request):
    enforce(request, "public_menu", 60, 60)
    menu_url = _build_menu_url(cafe_id)
    qr = qrcode.QRCode(version=1, box_size=10, border=4)
    qr.add_data(menu_url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return Response(content=buf.getvalue(), media_type="image/png")

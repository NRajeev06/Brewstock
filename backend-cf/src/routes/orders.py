from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload, selectinload

import models
import schemas
from billing import money, payment_preview, price_order
from database import get_db
from rate_limits import enforce
from security import get_optional_owner, require_account

router = APIRouter(prefix="/orders", tags=["Orders"])
VALID_STATUSES = ("pending", "preparing", "ready", "completed")


def order_query(db, cafe_id):
    return db.query(models.Order).filter_by(cafe_id=cafe_id)


def find_order(db, cafe_id, order_id, lock=False):
    query = order_query(db, cafe_id).filter_by(id=order_id)
    if lock:
        query = query.with_for_update()
    order = query.first()
    if order is None:
        raise HTTPException(404, "Order not found")
    return order


@router.get("/", response_model=list[schemas.OrderOut])
async def get_orders(status: str | None = None, db: Session = Depends(get_db), owner=Depends(require_account)):
    query = order_query(db, owner["cafe_id"]).options(
        joinedload(models.Order.customer), selectinload(models.Order.charges),
        selectinload(models.Order.order_items).joinedload(models.OrderItem.menu_item).joinedload(models.MenuItem.category),
        selectinload(models.Order.order_items).joinedload(models.OrderItem.menu_item).selectinload(models.MenuItem.ingredients))
    if status:
        query = query.filter_by(status=status)
    return query.order_by(models.Order.created_at.desc()).all()


@router.get("/{order_id}", response_model=schemas.OrderOut)
async def get_order(order_id: int, db: Session = Depends(get_db), owner=Depends(require_account)):
    return find_order(db, owner["cafe_id"], order_id)


@router.post("/quote")
async def quote_order(payload: schemas.OrderCreate, request: Request, db: Session = Depends(get_db),
                owner=Depends(get_optional_owner)):
    if owner is None:
        await enforce(request, "public_menu", 240, 60)
    cafe_id = owner["cafe_id"] if owner else payload.cafe_id
    amounts, lines, _ = price_order(db, cafe_id, payload, owner is not None)
    return {**amounts, "lines": [{"menu_item_id": item.id, "subtotal": subtotal}
                                 for item, _, _, subtotal in lines]}


@router.post("/", response_model=schemas.OrderOut, status_code=201)
async def create_order(payload: schemas.OrderCreate, request: Request, db: Session = Depends(get_db),
                 owner=Depends(get_optional_owner)):
    if owner is None:
        await enforce(request, "public_order", 10, 60)
    cafe_id = owner["cafe_id"] if owner else payload.cafe_id
    amounts, lines, customer = price_order(db, cafe_id, payload, owner is not None)
    if customer:
        customer = db.query(models.Customer).filter_by(id=customer.id, cafe_id=cafe_id).populate_existing().with_for_update().one()
        reserved = db.query(func.sum(models.Order.loyalty_points_redeemed)).filter_by(
            cafe_id=cafe_id, customer_id=customer.id, payment_status="unpaid").scalar() or 0
        if payload.loyalty_points_redeemed and payload.loyalty_points_redeemed > (customer.loyalty_points or 0) - reserved:
            raise HTTPException(400, "Insufficient unreserved loyalty points.")

    table = None
    if owner and payload.table_id is not None:
        if payload.order_type != "dine_in":
            raise HTTPException(400, "A takeaway order cannot use a table.")
        table = db.query(models.Table).filter_by(id=payload.table_id, cafe_id=cafe_id).with_for_update().first()
        if not table or table.status != "available":
            raise HTTPException(409, "This table is no longer available.")
        table.status = "occupied"

    # Lock inventory in a consistent order across overlapping orders.
    required = {}
    for item, quantity, _, _ in lines:
        for ingredient in item.ingredients:
            item_id = ingredient.inventory_item_id
            used = Decimal(str(ingredient.quantity_used))
            if not used.is_finite() or used <= 0:
                raise HTTPException(400, "A recipe has an invalid ingredient quantity.")
            required[item_id] = required.get(item_id, Decimal(0)) + used * quantity
    inventory = db.query(models.Item).filter(models.Item.cafe_id == cafe_id, models.Item.id.in_(required)).order_by(
        models.Item.id).with_for_update().all() if required else []
    if len(inventory) != len(required):
        raise HTTPException(400, "An ingredient is unavailable.")
    for entry in inventory:
        needed = required[entry.id]
        remaining = Decimal(str(entry.stock)) - needed
        if remaining < 0:
            raise HTTPException(400, f"Not enough {entry.name} in stock.")
        entry.stock = float(round(remaining, 4))
        db.add(models.StockLog(item_id=entry.id, user_id=owner["user_id"] if owner else None,
                               type="used", quantity=-float(needed), note="Used for order"))

    charge_rows = amounts.pop("charges")
    for key in ("total_amount", "discount_amount", "discount_value"):
        amounts[key] = float(amounts[key])
    order = models.Order(
        cafe_id=cafe_id, customer_name=payload.customer_name, customer_id=customer.id if customer else None,
        table_id=table.id if table else None, table_number=table.name if table else payload.table_number,
        note=payload.note, order_type=payload.order_type, service_charge_amount=0, **amounts,
        charges=[models.OrderCharge(**row) for row in charge_rows],
        order_items=[models.OrderItem(menu_item_id=item.id, quantity=qty, unit_price=float(price), subtotal=float(line_total))
                     for item, qty, price, line_total in lines],
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return order


def release_table(db, order):
    if order.table_id:
        table = db.query(models.Table).filter_by(id=order.table_id, cafe_id=order.cafe_id).with_for_update().first()
        if table:
            table.status = "available"


@router.patch("/{order_id}/status", response_model=schemas.OrderOut)
async def update_order_status(order_id: int, payload: schemas.OrderStatusUpdate, db: Session = Depends(get_db),
                        owner=Depends(require_account)):
    if payload.status not in VALID_STATUSES:
        raise HTTPException(400, "Invalid order status.")
    order = find_order(db, owner["cafe_id"], order_id, lock=True)
    order.status = payload.status
    if order.status == "completed" and order.payment_status == "paid":
        release_table(db, order)
    db.commit()
    return order


@router.post("/{order_id}/payment/quote")
async def quote_payment(order_id: int, payload: schemas.CashQuote, db: Session = Depends(get_db), owner=Depends(require_account)):
    order = find_order(db, owner["cafe_id"], order_id)
    if order.payment_status == "paid":
        raise HTTPException(409, "Payment is already recorded.")
    return payment_preview(order.total_amount, payload.amount_tendered)


def unpaid_order(db, owner, order_id):
    order = find_order(db, owner["cafe_id"], order_id, lock=True)
    if order.payment_status == "paid":
        raise HTTPException(409, "Payment is already recorded.")
    return order


def record_payment(db, order, method, tendered=None, change=None):
    if order.customer_id:
        customer = db.query(models.Customer).filter_by(id=order.customer_id, cafe_id=order.cafe_id).with_for_update().first()
        if customer:
            customer.total_visits = (customer.total_visits or 0) + 1
            customer.total_spend = float(money(money(customer.total_spend or 0) + money(order.total_amount)))
            customer.loyalty_points = max(0, (customer.loyalty_points or 0) - (order.loyalty_points_redeemed or 0)
                                          + (order.loyalty_points_earned or 0))
    order.payment_status = "paid"
    order.payment_method = method
    order.paid_at = datetime.utcnow()
    order.amount_tendered = tendered
    order.change_returned = change
    release_table(db, order)
    db.commit()


@router.patch("/{order_id}/payment", response_model=schemas.OrderOut)
async def collect_payment(order_id: int, payload: schemas.PaymentUpdate, db: Session = Depends(get_db),
                    owner=Depends(require_account)):
    method = payload.payment_method
    if method not in ("cash", "card", "upi"):
        raise HTTPException(400, "Payment method must be cash, card or UPI.")
    order = unpaid_order(db, owner, order_id)
    tendered, change = None, None
    if method == "cash":
        if payload.amount_tendered is None:
            raise HTTPException(400, "Enter the cash amount received.")
        quote = payment_preview(order.total_amount, payload.amount_tendered)
        if not quote["can_confirm"]:
            raise HTTPException(400, f"Amount received is short by {quote['short_by']:.2f}.")
        tendered, change = quote["amount_tendered"], quote["change_returned"]
    elif payload.amount_tendered is not None:
        raise HTTPException(400, "Amount received only applies to cash payments.")
    record_payment(db, order, method, tendered, change)
    return order


@router.delete("/{order_id}", status_code=204)
async def delete_order(order_id: int, db: Session = Depends(get_db), owner=Depends(require_account)):
    db.delete(find_order(db, owner["cafe_id"], order_id, lock=True))
    db.commit()


@router.post("/{order_id}/trigger-card-terminal")
async def trigger_card_terminal(order_id: int, db: Session = Depends(get_db), owner=Depends(require_account)):
    import socket

    order = unpaid_order(db, owner, order_id)
    cafe = db.get(models.Cafe, order.cafe_id)
    if cafe.swipe_terminal_type == "simulated":
        record_payment(db, order, "card")
        return {"success": True, "simulated": True}
    amount_paise = int(money(order.total_amount) * 100)
    payload = f"01|ORDER_{order.id}|{amount_paise}|"
    try:
        with socket.create_connection((cafe.swipe_terminal_ip or "192.168.1.100", cafe.swipe_terminal_port or 8080), timeout=6) as terminal:
            terminal.sendall(payload.encode("ascii"))
            response = terminal.recv(1024).decode("ascii")
    except (OSError, UnicodeError):
        raise HTTPException(503, "The card terminal did not confirm the payment.") from None
    if "APPROVED" not in response and "SUCCESS" not in response and "00" not in response.split("|"):
        raise HTTPException(400, "The card terminal declined the payment.")
    order.payment_transaction_id = response
    record_payment(db, order, "card")
    return {"success": True}

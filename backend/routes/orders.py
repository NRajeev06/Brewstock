from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session, joinedload
from datetime import datetime
from typing import Optional
from database import get_db
from security import require_owner, get_optional_owner, check_public_order_rate_limit, get_owner_cafe_id
import models, schemas

router = APIRouter(prefix="/orders", tags=["Orders"])

VALID_STATUSES = ["pending", "preparing", "ready", "completed"]
VALID_PAYMENT_METHODS = ["cash", "card", "upi"]


@router.get("/", response_model=list[schemas.OrderOut])
def get_orders(cafe_id: int = 1, status: str = None, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    query = (
        db.query(models.Order)
        .options(
            joinedload(models.Order.customer),
            joinedload(models.Order.order_items)
            .joinedload(models.OrderItem.menu_item)
            .joinedload(models.MenuItem.category),
            joinedload(models.Order.order_items)
            .joinedload(models.OrderItem.menu_item)
            .joinedload(models.MenuItem.ingredients),
        )
        .filter(models.Order.cafe_id == cafe_id)
    )
    if status:
        query = query.filter(models.Order.status == status)
    return query.order_by(models.Order.created_at.desc()).all()


@router.get("/{order_id}", response_model=schemas.OrderOut)
def get_order(order_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    order = (
        db.query(models.Order)
        .options(
            joinedload(models.Order.customer),
            joinedload(models.Order.order_items)
            .joinedload(models.OrderItem.menu_item)
            .joinedload(models.MenuItem.category),
            joinedload(models.Order.order_items)
            .joinedload(models.OrderItem.menu_item)
            .joinedload(models.MenuItem.ingredients),
        )
        .filter(models.Order.id == order_id, models.Order.cafe_id == cafe_id)
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


@router.post("/", response_model=schemas.OrderOut, status_code=201)
def create_order(
    payload: schemas.OrderCreate,
    request: Request,
    db: Session = Depends(get_db),
    owner: Optional[dict] = Depends(get_optional_owner),
):
    if owner is None:
        check_public_order_rate_limit(request)
        order_cafe_id = payload.cafe_id
    else:
        order_cafe_id = get_owner_cafe_id(owner)

    if not payload.items:
        raise HTTPException(status_code=400, detail="Order must have at least one item")

    total = 0.0
    order_items = []

    for oi in payload.items:
        if oi.quantity <= 0:
            raise HTTPException(status_code=400, detail="Item quantity must be greater than 0")

        menu_item = db.query(models.MenuItem).options(
            joinedload(models.MenuItem.ingredients)
        ).filter(
            models.MenuItem.id == oi.menu_item_id,
            models.MenuItem.cafe_id == order_cafe_id,
        ).first()
        if not menu_item:
            raise HTTPException(status_code=404, detail=f"Menu item {oi.menu_item_id} not found")
        if not menu_item.is_available:
            raise HTTPException(status_code=400, detail=f"{menu_item.name} is not available")

        for ing in menu_item.ingredients:
            inv_item = db.query(models.Item).filter(
                models.Item.id == ing.inventory_item_id,
                models.Item.cafe_id == order_cafe_id,
            ).first()
            if inv_item:
                needed = ing.quantity_used * oi.quantity
                if inv_item.stock < needed:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Not enough {inv_item.name} in stock for {menu_item.name}"
                    )
                inv_item.stock = round(inv_item.stock - needed, 4)
                db.add(models.StockLog(
                    item_id=inv_item.id,
                    type="used",
                    quantity=-needed,
                    note=f"Used for order - {menu_item.name}"
                ))

        # Ignore client-supplied unit_price and subtotal; compute strictly from DB MenuItem.price
        server_unit_price = float(menu_item.price)
        subtotal = round(oi.quantity * server_unit_price, 2)
        total += subtotal
        order_items.append(models.OrderItem(
            menu_item_id=menu_item.id,
            quantity=oi.quantity,
            unit_price=server_unit_price,
            subtotal=subtotal
        ))

    if owner is None:
        # Unauthenticated customer QR orders cannot apply discounts, service charges, or loyalty redemptions
        discount_amt = 0.0
        discount_type = "none"
        discount_value = 0.0
        service_charge_amt = 0.0
        points_redeemed = 0
        customer_id = None
        table_id = None
    else:
        discount_amt = float(payload.discount_amount or 0.0)
        discount_type = payload.discount_type or "none"
        discount_value = float(payload.discount_value or 0.0)
        service_charge_amt = float(payload.service_charge_amount or 0.0)
        points_redeemed = int(payload.loyalty_points_redeemed or 0)
        customer_id = payload.customer_id
        table_id = payload.table_id
        if discount_amt < 0 or service_charge_amt < 0 or points_redeemed < 0:
            raise HTTPException(status_code=400, detail="Discounts, service charge, and redeemed points cannot be negative")
        discount_amt = min(total, discount_amt)

    gst_amt = max(0.0, (total - discount_amt + service_charge_amt) * 0.05)
    final_total = max(0.0, total - discount_amt + service_charge_amt + gst_amt - points_redeemed)
    points_earned = max(0, int(max(0.0, total - discount_amt) / 100))

    order = models.Order(
        cafe_id=order_cafe_id,
        customer_name=payload.customer_name,
        customer_id=customer_id,
        table_id=table_id,
        table_number=payload.table_number,
        discount_amount=round(discount_amt, 2),
        discount_type=discount_type,
        discount_value=discount_value,
        service_charge_amount=round(service_charge_amt, 2),
        loyalty_points_redeemed=points_redeemed,
        loyalty_points_earned=points_earned,
        note=payload.note,
        total_amount=round(final_total, 2),
        order_items=order_items
    )
    db.add(order)

    # Mark table as occupied if assigned
    if table_id:
        table = db.query(models.Table).filter(models.Table.id == table_id, models.Table.cafe_id == order_cafe_id).first()
        if table:
            table.status = "occupied"

    db.commit()
    db.refresh(order)
    return order


@router.patch("/{order_id}/status", response_model=schemas.OrderOut)
def update_order_status(order_id: int, payload: schemas.OrderStatusUpdate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    if payload.status not in VALID_STATUSES:
        raise HTTPException(status_code=400, detail=f"Status must be one of {VALID_STATUSES}")
    cafe_id = get_owner_cafe_id(owner)
    order = db.query(models.Order).filter(models.Order.id == order_id, models.Order.cafe_id == cafe_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    order.status = payload.status

    # Free up table when order completed and paid
    if payload.status == "completed" and order.table_id:
        table = db.query(models.Table).filter(models.Table.id == order.table_id, models.Table.cafe_id == cafe_id).first()
        if table and order.payment_status == "paid":
            table.status = "available"

    db.commit()
    db.refresh(order)
    return order


@router.patch("/{order_id}/payment", response_model=schemas.OrderOut)
def collect_payment(order_id: int, payload: schemas.PaymentUpdate, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    if payload.payment_method not in VALID_PAYMENT_METHODS:
        raise HTTPException(status_code=400, detail=f"Payment method must be one of {VALID_PAYMENT_METHODS}")
    cafe_id = get_owner_cafe_id(owner)
    order = db.query(models.Order).filter(models.Order.id == order_id, models.Order.cafe_id == cafe_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    order.payment_status = "paid"
    order.payment_method = payload.payment_method
    order.paid_at = datetime.utcnow()

    # Update customer loyalty points, visits, and spend if customer linked
    if order.customer_id:
        cust = db.query(models.Customer).filter(models.Customer.id == order.customer_id, models.Customer.cafe_id == cafe_id).first()
        if cust:
            cust.total_visits += 1
            cust.total_spend = round(cust.total_spend + order.total_amount, 2)
            cust.loyalty_points = max(0, cust.loyalty_points - (order.loyalty_points_redeemed or 0) + (order.loyalty_points_earned or 0))

    # Free up table when payment is collected
    if order.table_id:
        table = db.query(models.Table).filter(models.Table.id == order.table_id, models.Table.cafe_id == cafe_id).first()
        if table:
            table.status = "available"

    db.commit()
    db.refresh(order)
    return order


@router.delete("/{order_id}", status_code=204)
def delete_order(order_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    order = db.query(models.Order).filter(models.Order.id == order_id, models.Order.cafe_id == cafe_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    db.delete(order)
    db.commit()


# ─── Razorpay PG & Socket Terminal Helpers ───────────────────

def razorpay_create_qr_code(key_id: str, key_secret: str, amount_rupees: float, order_id: int):
    import urllib.request
    import urllib.error
    import json
    import base64
    url = "https://api.razorpay.com/v1/payments/qr_codes"
    
    amount_paise = int(amount_rupees * 100)
    data = {
        "type": "upi_qr",
        "name": f"BrewStock Cafe Order #{order_id}",
        "usage": "single_use",
        "fixed_amount": True,
        "amount": amount_paise,
        "description": f"BrewStock Café POS Payment for Order #{order_id}"
    }
    
    req = urllib.request.Request(url, data=json.dumps(data).encode("utf-8"))
    req.add_header("Content-Type", "application/json")
    
    auth_str = f"{key_id}:{key_secret}"
    auth_encoded = base64.b64encode(auth_str.encode("utf-8")).decode("utf-8")
    req.add_header("Authorization", f"Basic {auth_encoded}")
    
    try:
        with urllib.request.urlopen(req, timeout=8) as response:
            res_data = json.loads(response.read().decode("utf-8"))
            return {
                "success": True,
                "qr_id": res_data.get("id"),
                "image_url": res_data.get("image_url")
            }
    except urllib.error.HTTPError as e:
        err_msg = e.read().decode("utf-8")
        try:
            err_json = json.loads(err_msg)
            error_desc = err_json.get("error", {}).get("description", "Razorpay PG Error")
        except:
            error_desc = err_msg
        return {"success": False, "error": error_desc}
    except Exception as e:
        return {"success": False, "error": str(e)}


def razorpay_check_payment_status(key_id: str, key_secret: str, qr_id: str):
    import urllib.request
    import json
    import base64
    url = f"https://api.razorpay.com/v1/payments?qr_code_id={qr_id}"
    
    req = urllib.request.Request(url)
    auth_str = f"{key_id}:{key_secret}"
    auth_encoded = base64.b64encode(auth_str.encode("utf-8")).decode("utf-8")
    req.add_header("Authorization", f"Basic {auth_encoded}")
    
    try:
        with urllib.request.urlopen(req, timeout=8) as response:
            res_data = json.loads(response.read().decode("utf-8"))
            items = res_data.get("items", [])
            for item in items:
                if item.get("status") in ["captured", "authorized"]:
                    return {
                        "paid": True,
                        "transaction_id": item.get("id"),
                        "method": item.get("method")
                    }
            return {"paid": False}
    except Exception as e:
        return {"paid": False, "error": str(e)}


def send_pinelabs_transaction(ip: str, port: int, amount_rupees: float, order_id: int):
    import socket
    amount_paise = int(amount_rupees * 100)
    payload = f"01|ORDER_{order_id}|{amount_paise}|"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(6.0)
        s.connect((ip, port))
        s.sendall(payload.encode('ascii'))
        response = s.recv(1024).decode('ascii')
        s.close()
        if "APPROVED" in response or "00" in response or "SUCCESS" in response:
            return {"success": True, "reference": response}
        else:
            return {"success": False, "error": f"Declined: {response}"}
    except Exception as e:
        return {"success": False, "error": f"Terminal offline at {ip}:{port} ({str(e)})"}


# ─── Order Payment Endpoints ───────────────────

@router.post("/{order_id}/create-payment-qr")
def create_payment_qr(order_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    order = db.query(models.Order).filter(models.Order.id == order_id, models.Order.cafe_id == cafe_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
        
    cafe = db.query(models.Cafe).filter(models.Cafe.id == order.cafe_id).first()
    if not cafe:
        raise HTTPException(status_code=404, detail="Cafe not found")
        
    if cafe.upi_integration_type == "razorpay" and cafe.razorpay_key_id and cafe.razorpay_key_secret:
        res = razorpay_create_qr_code(
            cafe.razorpay_key_id, 
            cafe.razorpay_key_secret, 
            order.total_amount, 
            order.id
        )
        if res.get("success"):
            order.razorpay_qr_id = res.get("qr_id")
            db.commit()
            return {
                "integration": "razorpay",
                "qr_id": res.get("qr_id"),
                "image_url": res.get("image_url")
            }
        else:
            return {
                "integration": "p2p",
                "upi_id": cafe.upi_id or "merchant@upi",
                "error": res.get("error")
            }
    else:
        return {
            "integration": "p2p",
            "upi_id": cafe.upi_id or "merchant@upi"
        }


@router.get("/{order_id}/check-payment-status")
def check_payment_status(order_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    order = db.query(models.Order).filter(models.Order.id == order_id, models.Order.cafe_id == cafe_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
        
    if order.payment_status == "paid":
        return {"paid": True, "transaction_id": order.payment_transaction_id}
        
    cafe = db.query(models.Cafe).filter(models.Cafe.id == order.cafe_id).first()
    if not cafe:
        raise HTTPException(status_code=404, detail="Cafe not found")
        
    if cafe.upi_integration_type == "razorpay" and order.razorpay_qr_id:
        res = razorpay_check_payment_status(
            cafe.razorpay_key_id,
            cafe.razorpay_key_secret,
            order.razorpay_qr_id
        )
        if res.get("paid"):
            order.payment_status = "paid"
            order.payment_method = "upi"
            order.payment_transaction_id = res.get("transaction_id")
            order.paid_at = datetime.utcnow()
            
            if order.status == "completed" and order.table_id:
                table = db.query(models.Table).filter(models.Table.id == order.table_id, models.Table.cafe_id == cafe_id).first()
                if table:
                    table.status = "available"
            db.commit()
            return {"paid": True, "transaction_id": res.get("transaction_id")}
            
    return {"paid": False}


@router.post("/{order_id}/trigger-card-terminal")
def trigger_card_terminal(order_id: int, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    order = db.query(models.Order).filter(models.Order.id == order_id, models.Order.cafe_id == cafe_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
        
    cafe = db.query(models.Cafe).filter(models.Cafe.id == order.cafe_id).first()
    if not cafe:
        raise HTTPException(status_code=404, detail="Cafe not found")
        
    if cafe.swipe_terminal_type == "simulated":
        import time
        time.sleep(1.0)
        order.payment_status = "paid"
        order.payment_method = "card"
        order.paid_at = datetime.utcnow()
        db.commit()
        return {"success": True, "simulated": True}
    else:
        res = send_pinelabs_transaction(
            cafe.swipe_terminal_ip or "192.168.1.100",
            cafe.swipe_terminal_port or 8080,
            order.total_amount,
            order.id
        )
        if res.get("success"):
            order.payment_status = "paid"
            order.payment_method = "card"
            order.payment_transaction_id = res.get("reference")
            order.paid_at = datetime.utcnow()
            
            if order.status == "completed" and order.table_id:
                table = db.query(models.Table).filter(models.Table.id == order.table_id, models.Table.cafe_id == cafe_id).first()
                if table:
                    table.status = "available"
            db.commit()
            return {"success": True, "transaction_id": res.get("reference")}
        else:
            raise HTTPException(status_code=400, detail=res.get("error"))
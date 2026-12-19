from decimal import Decimal, ROUND_HALF_UP

from fastapi import HTTPException
from sqlalchemy.orm import selectinload

import models

CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def money(value) -> Decimal:
    return Decimal(str(value)).quantize(CENT, rounding=ROUND_HALF_UP)


def inventory_value(item) -> Decimal:
    return money(Decimal(str(item.stock or 0)) * Decimal(str(item.unit_price or 0)))


def payment_preview(amount_due, tendered):
    due = money(amount_due)
    thresholds = {Decimal(n) for n in (50, 100, 200, 500)}
    for step in (Decimal(10), Decimal(50), Decimal(100), Decimal(500)):
        threshold = (due // step + (due % step > 0)) * step
        if threshold <= due:
            threshold += step
        thresholds.add(threshold)
    received = money(tendered) if tendered is not None else None
    return {"amount_due": due, "amount_tendered": received,
            "change_returned": max(ZERO, received - due) if received is not None else ZERO,
            "short_by": max(ZERO, due - received) if received is not None else ZERO,
            "can_confirm": received is not None and received >= due,
            "suggestions": sorted(thresholds)}


def current_charges(db, cafe_id, order_type):
    return db.query(models.Charge).filter(models.Charge.cafe_id == cafe_id, models.Charge.active.is_(True),
                                          models.Charge.applies_to.in_(("all", order_type))).order_by(models.Charge.id).all()


def price_order(db, cafe_id, payload, authenticated):
    cafe = db.get(models.Cafe, cafe_id)
    if cafe is None:
        raise HTTPException(404, "Café not found.")
    counts = {}
    for item in payload.items:
        if not 1 <= item.quantity <= 20:
            raise HTTPException(400, "Quantity must be between 1 and 20.")
        counts[item.menu_item_id] = counts.get(item.menu_item_id, 0) + item.quantity
        if counts[item.menu_item_id] > 20:
            raise HTTPException(400, "Maximum quantity is 20 per item.")
    menu = db.query(models.MenuItem).options(selectinload(models.MenuItem.ingredients)).filter(
        models.MenuItem.cafe_id == cafe_id, models.MenuItem.id.in_(counts)
    ).all()
    by_id = {item.id: item for item in menu}
    lines = []
    for item_id, qty in counts.items():
        item = by_id.get(item_id)
        if not item or not item.is_available:
            raise HTTPException(400, "A menu item is unavailable.")
        price = Decimal(str(item.price))
        if not price.is_finite() or price < 0 or price >= 100_000_000:
            raise HTTPException(400, "A menu item has an invalid price.")
        price = money(price)
        lines.append((item, qty, price, money(price * qty)))
    subtotal = sum((line[3] for line in lines), ZERO)

    customer = None
    discount, points = ZERO, 0
    discount_type, discount_value = "none", ZERO
    if authenticated:
        discount_type = payload.discount_type
        discount_value = money(payload.discount_value)
        if discount_type == "percent":
            if discount_value > 100:
                raise HTTPException(400, "Percentage discount cannot exceed 100.")
            discount = money(subtotal * discount_value / 100)
        elif discount_type == "fixed":
            discount = min(subtotal, discount_value)
        elif discount_value:
            raise HTTPException(400, "Choose a discount type.")
        if payload.customer_id:
            customer = db.query(models.Customer).filter_by(cafe_id=cafe_id, id=payload.customer_id).first()
            if not customer:
                raise HTTPException(400, "Customer not found in this café.")
        points = payload.loyalty_points_redeemed
        if points and (not customer or points > (customer.loyalty_points or 0)):
            raise HTTPException(400, "Insufficient loyalty points.")

    basis = subtotal - discount
    charge_rows = [
        {"name": charge.name, "type": charge.type, "rate": money(charge.value),
         "amount": money(basis * charge.value / 100 if charge.type == "percentage" else charge.value)}
        for charge in current_charges(db, cafe_id, payload.order_type)
    ]
    before_redemption = basis + sum((row["amount"] for row in charge_rows), ZERO)
    if points > before_redemption:
        raise HTTPException(400, "Loyalty points exceed the order total.")
    gst_applies = any(row["name"].strip().casefold() == "gst" for row in charge_rows)
    amounts = {"subtotal": subtotal, "discount_amount": discount, "discount_type": discount_type,
               "discount_value": discount_value, "loyalty_points_redeemed": points,
               "loyalty_points_earned": int(basis // 100),
               "charges": charge_rows, "total_amount": money(before_redemption - points),
               "bill_business_name": cafe.business_name if gst_applies else None,
               "bill_gstin": cafe.gstin if gst_applies else None}
    return amounts, lines, customer

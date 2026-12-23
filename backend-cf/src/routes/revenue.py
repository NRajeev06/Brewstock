import csv
import io
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import case, func
from database import get_db
from security import require_owner, get_owner_cafe_id
from datetime import datetime, timedelta
import models
from billing import money, ZERO
from sqlalchemy.orm import selectinload

router = APIRouter(prefix="/revenue", tags=["Revenue"])


def get_date_range(period: str):
    now = datetime.utcnow()
    if period == "today":
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elif period == "week":
        start = now - timedelta(days=now.weekday())
        start = start.replace(hour=0, minute=0, second=0, microsecond=0)
    elif period == "month":
        start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    else:
        start = datetime(2000, 1, 1)
    return start, now


@router.get("/summary")
async def get_revenue_summary(cafe_id: int = 1, period: str = "today", db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    start, end = get_date_range(period)
    activity = case((models.Order.payment_status == "paid", func.coalesce(models.Order.paid_at, models.Order.created_at)),
                    else_=models.Order.created_at)

    # Fetch orders in period that are paid or completed
    revenue_orders = db.query(models.Order).options(
        joinedload(models.Order.order_items).joinedload(models.OrderItem.menu_item), selectinload(models.Order.charges)
    ).filter(
        models.Order.cafe_id == cafe_id,
        activity >= start,
        activity <= end,
        (models.Order.payment_status == "paid") | (models.Order.status == "completed")
    ).order_by(models.Order.created_at.desc()).all()

    paid_orders = [o for o in revenue_orders if o.payment_status == "paid"]

    total_revenue = sum(money(o.total_amount) for o in paid_orders)
    total_orders = len(paid_orders)
    completed_orders_count = sum(1 for o in revenue_orders if o.status == "completed")
    avg_bill = total_revenue / total_orders if total_orders > 0 else 0

    # Payment method breakdown
    payment_breakdown = {"cash": ZERO, "card": ZERO, "upi": ZERO}
    for o in paid_orders:
        if o.payment_method in payment_breakdown:
            payment_breakdown[o.payment_method] += money(o.total_amount)

    # Top selling items
    item_sales = {}
    for order in paid_orders:
        for oi in order.order_items:
            name = oi.menu_item.name if oi.menu_item else f"Item #{oi.menu_item_id}"
            if name not in item_sales:
                item_sales[name] = {"name": name, "qty": 0, "revenue": 0}
            item_sales[name]["qty"] += oi.quantity
            item_sales[name]["revenue"] += money(oi.subtotal)

    top_items = sorted(item_sales.values(), key=lambda x: x["revenue"], reverse=True)[:8]

    # Hourly breakdown (for today)
    hourly = {}
    if period == "today":
        for o in paid_orders:
            hour = (o.paid_at or o.created_at).strftime("%H:00")
            if hour not in hourly:
                hourly[hour] = {"hour": hour, "revenue": 0, "orders": 0}
            hourly[hour]["revenue"] += money(o.total_amount)
            hourly[hour]["orders"] += 1
    hourly_data = sorted(hourly.values(), key=lambda x: x["hour"])

    # Daily breakdown (for week/month/all)
    daily = {}
    if period != "today":
        for o in paid_orders:
            day = (o.paid_at or o.created_at).strftime("%d %b")
            if day not in daily:
                daily[day] = {"day": day, "revenue": 0, "orders": 0}
            daily[day]["revenue"] += money(o.total_amount)
            daily[day]["orders"] += 1
    daily_data = sorted(daily.values(), key=lambda x: x["day"])

    # Completed and paid orders details
    completed_orders_list = []
    for o in revenue_orders:
        items_detail = []
        for oi in o.order_items:
            items_detail.append({
                "id": oi.id,
                "menu_item_id": oi.menu_item_id,
                "name": oi.menu_item.name if oi.menu_item else f"Item #{oi.menu_item_id}",
                "quantity": oi.quantity,
                "unit_price": oi.unit_price,
                "subtotal": oi.subtotal
            })
        completed_orders_list.append({
            "id": o.id,
            "customer_name": o.customer_name or "Walk-in Customer",
            "table_number": o.table_number or "N/A",
            "status": o.status,
            "payment_status": o.payment_status,
            "payment_method": o.payment_method or "N/A",
            "subtotal": o.subtotal,
            "order_type": o.order_type,
            "discount_amount": o.discount_amount,
            "service_charge_amount": o.service_charge_amount,
            "loyalty_points_redeemed": o.loyalty_points_redeemed,
            "amount_tendered": o.amount_tendered,
            "change_returned": o.change_returned,
            "bill_business_name": o.bill_business_name,
            "bill_gstin": o.bill_gstin,
            "charges": [{"name": c.name, "type": c.type, "rate": c.rate, "amount": c.amount} for c in o.charges],
            "total_amount": money(o.total_amount),
            "note": o.note,
            "created_at": o.created_at.isoformat() if o.created_at else None,
            "paid_at": o.paid_at.isoformat() if o.paid_at else None,
            "items": items_detail
        })

    charges_by_name = {}
    for order in paid_orders:
        for charge in order.charges:
            charges_by_name[charge.name] = charges_by_name.get(charge.name, ZERO) + charge.amount

    return {
        "charges_by_name": charges_by_name,
        "total_charges_collected": sum(charges_by_name.values(), ZERO),
        "period": period,
        "total_revenue": money(total_revenue),
        "total_orders": total_orders,
        "completed_orders_count": completed_orders_count,
        "avg_bill": money(avg_bill),
        "payment_breakdown": payment_breakdown,
        "top_items": top_items,
        "hourly_data": hourly_data,
        "daily_data": daily_data,
        "completed_orders": completed_orders_list,
    }


@router.get("/export/csv")
async def export_revenue(period: str = "today", db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    report = await get_revenue_summary(period=period, db=db, owner=owner)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Order", "Status", "Payment", "Subtotal", "Charges", "Total", "Received", "Change"])
    for order in report["completed_orders"]:
        if order["payment_status"] != "paid":
            continue
        charges = ", ".join(f"{c['name']} {c['amount']:.2f}" for c in order["charges"])
        if charges.lstrip().startswith(("=", "+", "-", "@")):
            charges = "'" + charges
        writer.writerow([order["id"], order["payment_status"], order["payment_method"], order["subtotal"], charges,
                         order["total_amount"], order["amount_tendered"], order["change_returned"]])
    return Response(output.getvalue(), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="revenue.csv"'})


@router.get("/daily-settlement")
async def get_daily_settlement(cafe_id: int = 1, date_str: str = None, db: Session = Depends(get_db),
                         owner: dict = Depends(require_owner),
                         opening_float: Annotated[Decimal, Query(ge=0, le=100000000)] = Decimal(0)):
    cafe_id = get_owner_cafe_id(owner)
    now = datetime.utcnow()
    if date_str:
        try:
            target_date = datetime.strptime(date_str, "%Y-%m-%d")
        except Exception:
            target_date = now
    else:
        target_date = now

    start = target_date.replace(hour=0, minute=0, second=0, microsecond=0)
    end = target_date.replace(hour=23, minute=59, second=59, microsecond=999999)

    orders = db.query(models.Order).options(
        joinedload(models.Order.order_items).joinedload(models.OrderItem.menu_item)
    ).filter(
        models.Order.cafe_id == cafe_id,
        models.Order.created_at >= start,
        models.Order.created_at <= end
    ).order_by(models.Order.created_at.asc()).all()

    paid_orders = [o for o in orders if o.payment_status == "paid"]
    unpaid_orders = [o for o in orders if o.payment_status != "paid"]

    total_revenue = sum(money(o.total_amount) for o in paid_orders)
    cash_revenue = sum(money(o.total_amount) for o in paid_orders if o.payment_method == "cash")
    card_revenue = sum(money(o.total_amount) for o in paid_orders if o.payment_method == "card")
    upi_revenue = sum(money(o.total_amount) for o in paid_orders if o.payment_method == "upi")

    dine_in_orders = sum(1 for o in orders if o.order_type == "dine_in" or (
        o.order_type is None and "TAKEAWAY" not in (o.note or "") and
        ("DINE IN" in (o.note or "") or o.table_number not in (None, "", "N/A"))
    ))
    takeaway_orders = len(orders) - dine_in_orders

    item_sales = {}
    for o in paid_orders:
        for oi in o.order_items:
            name = oi.menu_item.name if oi.menu_item else f"Item #{oi.menu_item_id}"
            if name not in item_sales:
                item_sales[name] = {"name": name, "qty": 0, "subtotal": ZERO}
            item_sales[name]["qty"] += oi.quantity
            item_sales[name]["subtotal"] += money(oi.subtotal)

    top_items = sorted(item_sales.values(), key=lambda x: x["subtotal"], reverse=True)[:5]

    first_order_time = orders[0].created_at.strftime("%I:%M %p") if orders else "N/A"
    last_order_time = orders[-1].created_at.strftime("%I:%M %p") if orders else "N/A"

    return {
        "settlement_date": start.strftime("%Y-%m-%d"),
        "settlement_time": now.strftime("%Y-%m-%d %H:%M:%S"),
        "total_orders": len(orders),
        "completed_orders": sum(1 for o in orders if o.status == "completed"),
        "paid_orders": len(paid_orders),
        "unpaid_orders": len(unpaid_orders),
        "unpaid_amount": money(sum(money(o.total_amount) for o in unpaid_orders)),
        "total_revenue": money(total_revenue),
        "avg_bill": money(total_revenue / len(paid_orders)) if paid_orders else 0.0,
        "cash_revenue": money(cash_revenue),
        "opening_float": money(opening_float),
        "expected_cash": money(money(opening_float) + money(cash_revenue)),
        "card_revenue": money(card_revenue),
        "upi_revenue": money(upi_revenue),
        "dine_in_orders": dine_in_orders,
        "takeaway_orders": takeaway_orders,
        "first_order_time": first_order_time,
        "last_order_time": last_order_time,
        "top_items": top_items,
    }

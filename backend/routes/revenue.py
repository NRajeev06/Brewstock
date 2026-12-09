from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from database import get_db
from security import require_owner, get_owner_cafe_id
from datetime import datetime, timedelta
import models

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
def get_revenue_summary(cafe_id: int = 1, period: str = "today", db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
    cafe_id = get_owner_cafe_id(owner)
    start, end = get_date_range(period)

    # Fetch orders in period that are paid or completed
    revenue_orders = db.query(models.Order).options(
        joinedload(models.Order.order_items).joinedload(models.OrderItem.menu_item)
    ).filter(
        models.Order.cafe_id == cafe_id,
        models.Order.created_at >= start,
        models.Order.created_at <= end,
        (models.Order.payment_status == "paid") | (models.Order.status == "completed")
    ).order_by(models.Order.created_at.desc()).all()

    paid_orders = [o for o in revenue_orders if o.payment_status == "paid"]

    total_revenue = sum(o.total_amount for o in paid_orders)
    total_orders = len(paid_orders)
    completed_orders_count = sum(1 for o in revenue_orders if o.status == "completed")
    avg_bill = total_revenue / total_orders if total_orders > 0 else 0

    # Payment method breakdown
    payment_breakdown = {"cash": 0.0, "card": 0.0, "upi": 0.0}
    for o in paid_orders:
        if o.payment_method in payment_breakdown:
            payment_breakdown[o.payment_method] += o.total_amount

    # Top selling items
    item_sales = {}
    for order in paid_orders:
        for oi in order.order_items:
            name = oi.menu_item.name if oi.menu_item else f"Item #{oi.menu_item_id}"
            if name not in item_sales:
                item_sales[name] = {"name": name, "qty": 0, "revenue": 0}
            item_sales[name]["qty"] += oi.quantity
            item_sales[name]["revenue"] += oi.subtotal

    top_items = sorted(item_sales.values(), key=lambda x: x["revenue"], reverse=True)[:8]

    # Hourly breakdown (for today)
    hourly = {}
    if period == "today":
        for o in paid_orders:
            hour = o.created_at.strftime("%H:00")
            if hour not in hourly:
                hourly[hour] = {"hour": hour, "revenue": 0, "orders": 0}
            hourly[hour]["revenue"] += o.total_amount
            hourly[hour]["orders"] += 1
    hourly_data = sorted(hourly.values(), key=lambda x: x["hour"])

    # Daily breakdown (for week/month/all)
    daily = {}
    if period != "today":
        for o in paid_orders:
            day = o.created_at.strftime("%d %b")
            if day not in daily:
                daily[day] = {"day": day, "revenue": 0, "orders": 0}
            daily[day]["revenue"] += o.total_amount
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
            "total_amount": round(o.total_amount, 2),
            "note": o.note,
            "created_at": o.created_at.isoformat() if o.created_at else None,
            "paid_at": o.paid_at.isoformat() if o.paid_at else None,
            "items": items_detail
        })

    return {
        "period": period,
        "total_revenue": round(total_revenue, 2),
        "total_orders": total_orders,
        "completed_orders_count": completed_orders_count,
        "avg_bill": round(avg_bill, 2),
        "payment_breakdown": payment_breakdown,
        "top_items": top_items,
        "hourly_data": hourly_data,
        "daily_data": daily_data,
        "completed_orders": completed_orders_list,
    }


@router.get("/daily-settlement")
def get_daily_settlement(cafe_id: int = 1, date_str: str = None, db: Session = Depends(get_db), owner: dict = Depends(require_owner)):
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

    total_revenue = sum(o.total_amount for o in paid_orders)
    cash_revenue = sum(o.total_amount for o in paid_orders if o.payment_method == "cash")
    card_revenue = sum(o.total_amount for o in paid_orders if o.payment_method == "card")
    upi_revenue = sum(o.total_amount for o in paid_orders if o.payment_method == "upi")

    dine_in_orders = sum(1 for o in orders if (o.note and "DINE IN" in o.note) or (o.table_number and o.table_number != "N/A"))
    takeaway_orders = sum(1 for o in orders if (o.note and "TAKEAWAY" in o.note) or not o.table_number or o.table_number == "N/A")

    item_sales = {}
    for o in paid_orders:
        for oi in o.order_items:
            name = oi.menu_item.name if oi.menu_item else f"Item #{oi.menu_item_id}"
            if name not in item_sales:
                item_sales[name] = {"name": name, "qty": 0, "subtotal": 0.0}
            item_sales[name]["qty"] += oi.quantity
            item_sales[name]["subtotal"] += oi.subtotal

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
        "unpaid_amount": round(sum(o.total_amount for o in unpaid_orders), 2),
        "total_revenue": round(total_revenue, 2),
        "avg_bill": round(total_revenue / len(paid_orders), 2) if paid_orders else 0.0,
        "cash_revenue": round(cash_revenue, 2),
        "card_revenue": round(card_revenue, 2),
        "upi_revenue": round(upi_revenue, 2),
        "dine_in_orders": dine_in_orders,
        "takeaway_orders": takeaway_orders,
        "first_order_time": first_order_time,
        "last_order_time": last_order_time,
        "top_items": top_items,
    }

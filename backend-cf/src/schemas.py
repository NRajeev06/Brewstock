from pydantic import BaseModel, Field, field_validator
from typing import Annotated, Literal, Optional
from datetime import date, datetime
from decimal import Decimal


# ─── Category ────────────────────────────────────────────────
class CategoryBase(BaseModel):
    name: str
    color: Optional[str] = None

class CategoryCreate(CategoryBase):
    cafe_id: int

class CategoryOut(CategoryBase):
    id: int
    cafe_id: int
    class Config:
        from_attributes = True


# ─── Supplier ────────────────────────────────────────────────
class SupplierBase(BaseModel):
    name: str
    contact: Optional[str] = None
    email: Optional[str] = None
    notes: Optional[str] = None

class SupplierCreate(SupplierBase):
    cafe_id: int

class SupplierOut(SupplierBase):
    id: int
    cafe_id: int
    class Config:
        from_attributes = True


# ─── Item ────────────────────────────────────────────────────
class ItemBase(BaseModel):
    name: str
    unit: str
    stock: float = 0.0
    min_stock: float = 0.0
    unit_price: float = 0.0
    expiry_date: Optional[date] = None
    category_id: Optional[int] = None
    supplier_id: Optional[int] = None

class ItemCreate(ItemBase):
    cafe_id: int
    unit_price: Decimal = Field(default=Decimal(0), ge=0, le=100000000)

class ItemUpdate(BaseModel):
    name: Optional[str] = None
    unit: Optional[str] = None
    stock: Optional[float] = None
    min_stock: Optional[float] = None
    unit_price: Annotated[Decimal, Field(ge=0, le=100000000)] | None = None
    expiry_date: Optional[date] = None
    category_id: Optional[int] = None
    supplier_id: Optional[int] = None

class ItemOut(ItemBase):
    id: int
    cafe_id: int
    created_at: datetime
    category: Optional[CategoryOut] = None
    supplier: Optional[SupplierOut] = None
    is_low_stock: bool = False
    inventory_value: float = 0

    class Config:
        from_attributes = True


# ─── Stock Log ───────────────────────────────────────────────
class StockLogBase(BaseModel):
    item_id: int
    type: str
    quantity: float
    note: Optional[str] = None

class StockLogCreate(StockLogBase):
    user_id: Optional[int] = None

class StockLogOut(StockLogBase):
    id: int
    user_id: Optional[int]
    logged_at: datetime
    class Config:
        from_attributes = True


# ─── Dashboard ───────────────────────────────────────────────
class DashboardStats(BaseModel):
    total_items: int
    low_stock_count: int
    total_inventory_value: float
    total_categories: int
    low_stock_items: list[ItemOut]


# ─── Menu ─────────────────────────────────────────────────────
class MenuCategoryBase(BaseModel):
    name: str
    icon: Optional[str] = None
    sort_order: int = 0

class MenuCategoryCreate(MenuCategoryBase):
    cafe_id: int

class MenuCategoryOut(MenuCategoryBase):
    id: int
    cafe_id: int
    class Config:
        from_attributes = True

class MenuItemIngredientIn(BaseModel):
    inventory_item_id: int
    quantity_used: float

class MenuItemIngredientOut(MenuItemIngredientIn):
    id: int
    menu_item_id: int
    class Config:
        from_attributes = True

class MenuItemBase(BaseModel):
    name: str
    description: Optional[str] = None
    price: float
    image_url: Optional[str] = None
    is_available: int = 1
    category_id: Optional[int] = None

class MenuItemCreate(MenuItemBase):
    price: Decimal = Field(ge=0, lt=100000000)
    cafe_id: int
    ingredients: list[MenuItemIngredientIn] = []

class MenuItemUpdate(MenuItemBase):
    price: Decimal = Field(ge=0, lt=100000000)
    ingredients: list[MenuItemIngredientIn] = []

class MenuItemOut(MenuItemBase):
    id: int
    cafe_id: int
    created_at: datetime
    category: Optional[MenuCategoryOut] = None
    ingredients: list[MenuItemIngredientOut] = []
    class Config:
        from_attributes = True


# ─── Tables ───────────────────────────────────────────────────
class TableBase(BaseModel):
    name: str
    capacity: int = 4

class TableCreate(TableBase):
    cafe_id: int

class TableUpdate(BaseModel):
    name: Optional[str] = None
    capacity: Optional[int] = None
    status: Optional[str] = None
    reserved_name: Optional[str] = None
    reserved_time: Optional[datetime] = None
    reserved_phone: Optional[str] = None

class TableOut(TableBase):
    id: int
    cafe_id: int
    status: str
    reserved_name: Optional[str] = None
    reserved_time: Optional[datetime] = None
    reserved_phone: Optional[str] = None
    class Config:
        from_attributes = True


# ─── Customer ─────────────────────────────────────────────────
class CustomerBase(BaseModel):
    name: str
    phone: str
    email: Optional[str] = None

class CustomerCreate(CustomerBase):
    cafe_id: int

class CustomerOut(CustomerBase):
    id: int
    cafe_id: int
    loyalty_points: int = 0
    total_visits: int = 0
    total_spend: float = 0.0
    created_at: datetime
    class Config:
        from_attributes = True


# ─── Orders ───────────────────────────────────────────────────
class OrderItemCreate(BaseModel):
    menu_item_id: int
    quantity: int


class NewOrderItem(OrderItemCreate):
    menu_item_id: int = Field(gt=0, strict=True)
    quantity: int = Field(ge=1, le=20, strict=True)

class OrderItemOut(OrderItemCreate):
    unit_price: float
    subtotal: float
    id: int
    order_id: int
    menu_item: Optional[MenuItemOut] = None
    class Config:
        from_attributes = True

class OrderCreate(BaseModel):
    cafe_id: int = Field(gt=0)
    customer_name: Optional[str] = Field(default=None, max_length=200)
    customer_id: Optional[int] = None
    table_id: Optional[int] = None
    table_number: Optional[str] = Field(default=None, max_length=80)
    order_type: Literal["dine_in", "takeaway"] = "dine_in"
    discount_type: Literal["none", "percent", "fixed"] = "none"
    discount_value: Decimal = Field(default=Decimal("0"), ge=0, max_digits=12, decimal_places=2)
    loyalty_points_redeemed: int = Field(default=0, ge=0, le=1000000)
    note: Optional[str] = Field(default=None, max_length=1000)
    items: list[NewOrderItem] = Field(min_length=1, max_length=50)


class OrderChargeOut(BaseModel):
    name: str
    type: str
    rate: float
    amount: float
    class Config:
        from_attributes = True

class OrderOut(BaseModel):
    id: int
    cafe_id: int
    customer_name: Optional[str] = None
    customer_id: Optional[int] = None
    table_id: Optional[int] = None
    table_number: Optional[str] = None
    status: str
    payment_status: str
    payment_method: Optional[str] = None
    total_amount: float
    subtotal: Optional[float] = None
    amount_tendered: Optional[float] = None
    order_type: Optional[str] = None
    change_returned: Optional[float] = None
    bill_business_name: Optional[str] = None
    bill_gstin: Optional[str] = None
    charges: list[OrderChargeOut] = Field(default_factory=list)
    discount_amount: Optional[float] = 0.0
    discount_type: Optional[str] = "none"
    discount_value: Optional[float] = 0.0
    service_charge_amount: Optional[float] = 0.0
    loyalty_points_redeemed: Optional[int] = 0
    loyalty_points_earned: Optional[int] = 0
    note: Optional[str] = None
    created_at: datetime
    paid_at: Optional[datetime] = None
    order_items: list[OrderItemOut] = []
    customer: Optional[CustomerOut] = None

    @field_validator("status", "payment_status", mode="before")
    @classmethod
    def legacy_status(cls, value, info):
        if value is None:
            return "pending" if info.field_name == "status" else "unpaid"
        return value

    class Config:
        from_attributes = True

class OrderStatusUpdate(BaseModel):
    status: str

class PaymentUpdate(BaseModel):
    payment_method: str  # cash, card, upi
    amount_tendered: Annotated[Decimal, Field(ge=0, max_digits=16, decimal_places=2)] | None = None


class CashQuote(BaseModel):
    amount_tendered: Annotated[Decimal, Field(ge=0, max_digits=16, decimal_places=2)] | None = None

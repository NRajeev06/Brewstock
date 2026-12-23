from sqlalchemy import Boolean, Column, Integer, Numeric, String, Float, Date, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base


class Cafe(Base):
    __tablename__ = "cafes"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    logo = Column(String, nullable=True)
    currency_symbol = Column(String, default="₹")
    admin_password = Column(String, nullable=True)
    business_name = Column(String(160), nullable=True)
    gstin = Column(String(15), nullable=True)
    upi_id = Column(String, default="merchant@upi")
    swipe_terminal_ip = Column(String, default="192.168.1.100")
    swipe_terminal_port = Column(Integer, default=8080)
    swipe_terminal_type = Column(String, default="simulated")
    razorpay_key_id = Column(String, nullable=True)
    razorpay_key_secret = Column(String, nullable=True)
    upi_integration_type = Column(String, default="p2p")
    theme = Column(String, default="dark")
    nav_layout = Column(String, default="top")
    created_at = Column(DateTime, server_default=func.now())

    users = relationship("User", back_populates="cafe")
    categories = relationship("Category", back_populates="cafe")
    items = relationship("Item", back_populates="cafe")
    suppliers = relationship("Supplier", back_populates="cafe")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=True)
    password_hash = Column(String, nullable=True)
    role = Column(String, default="staff")
    email_verified_at = Column(DateTime, nullable=True)
    is_active = Column(Boolean, default=True, nullable=True)
    failed_login_count = Column(Integer, default=0, nullable=True)
    locked_until = Column(DateTime, nullable=True)
    token_version = Column(Integer, default=0, nullable=True)
    pin = Column(String, nullable=True)

    cafe = relationship("Cafe", back_populates="users")
    stock_logs = relationship("StockLog", back_populates="user")


class GoogleAccount(Base):
    __tablename__ = "google_accounts"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    subject = Column(String(255), nullable=False, unique=True)


class Category(Base):
    __tablename__ = "categories"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    name = Column(String, nullable=False)
    color = Column(String, nullable=True)

    cafe = relationship("Cafe", back_populates="categories")
    items = relationship("Item", back_populates="category")


class Supplier(Base):
    __tablename__ = "suppliers"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    name = Column(String, nullable=False)
    contact = Column(String, nullable=True)
    email = Column(String, nullable=True)
    notes = Column(Text, nullable=True)

    cafe = relationship("Cafe", back_populates="suppliers")
    items = relationship("Item", back_populates="supplier")


class Item(Base):
    __tablename__ = "items"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    category_id = Column(Integer, ForeignKey("categories.id"), nullable=True)
    supplier_id = Column(Integer, ForeignKey("suppliers.id"), nullable=True)
    name = Column(String, nullable=False)
    unit = Column(String, nullable=False)
    stock = Column(Float, default=0.0)
    min_stock = Column(Float, default=0.0)
    unit_price = Column(Float, default=0.0)
    expiry_date = Column(Date, nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    cafe = relationship("Cafe", back_populates="items")
    category = relationship("Category", back_populates="items")
    supplier = relationship("Supplier", back_populates="items")
    stock_logs = relationship("StockLog", back_populates="item")


class StockLog(Base):
    __tablename__ = "stock_log"

    id = Column(Integer, primary_key=True, index=True)
    item_id = Column(Integer, ForeignKey("items.id"), nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    type = Column(String, nullable=False)
    quantity = Column(Float, nullable=False)
    note = Column(Text, nullable=True)
    logged_at = Column(DateTime, server_default=func.now())

    item = relationship("Item", back_populates="stock_logs")
    user = relationship("User", back_populates="stock_logs")


class MenuCategory(Base):
    __tablename__ = "menu_categories"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    name = Column(String, nullable=False)
    icon = Column(String, nullable=True)
    sort_order = Column(Integer, default=0)

    items = relationship("MenuItem", back_populates="category")


class MenuItem(Base):
    __tablename__ = "menu_items"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    category_id = Column(Integer, ForeignKey("menu_categories.id"), nullable=True)
    name = Column(String, nullable=False)
    description = Column(Text, nullable=True)
    price = Column(Float, nullable=False)
    image_url = Column(String, nullable=True)
    is_available = Column(Integer, default=1)
    created_at = Column(DateTime, server_default=func.now())

    category = relationship("MenuCategory", back_populates="items")
    ingredients = relationship("MenuItemIngredient", back_populates="menu_item")


class MenuItemIngredient(Base):
    __tablename__ = "menu_item_ingredients"

    id = Column(Integer, primary_key=True, index=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id"), nullable=False)
    inventory_item_id = Column(Integer, ForeignKey("items.id"), nullable=False)
    quantity_used = Column(Float, nullable=False)

    menu_item = relationship("MenuItem", back_populates="ingredients")
    inventory_item = relationship("Item")


class Table(Base):
    __tablename__ = "tables"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    name = Column(String, nullable=False)
    capacity = Column(Integer, default=4)
    status = Column(String, default="available")  # available, occupied, reserved
    reserved_name = Column(String, nullable=True)
    reserved_time = Column(DateTime, nullable=True)
    reserved_phone = Column(String, nullable=True)

    orders = relationship("Order", back_populates="table")


class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    name = Column(String, nullable=False)
    phone = Column(String, nullable=False, index=True)
    email = Column(String, nullable=True)
    loyalty_points = Column(Integer, default=0)
    total_visits = Column(Integer, default=0)
    total_spend = Column(Float, default=0.0)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    cafe = relationship("Cafe")
    orders = relationship("Order", back_populates="customer")


class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=True)
    customer_name = Column(String, nullable=True)
    table_id = Column(Integer, ForeignKey("tables.id"), nullable=True)
    table_number = Column(String, nullable=True)
    status = Column(String, default="pending")  # pending, preparing, ready, completed
    payment_status = Column(String, default="unpaid")  # unpaid, paid
    payment_method = Column(String, nullable=True)  # cash, card, upi
    total_amount = Column(Float, default=0.0)
    subtotal = Column(Numeric(16, 2), nullable=True)
    order_type = Column(String(12), nullable=True)
    amount_tendered = Column(Numeric(16, 2), nullable=True)
    change_returned = Column(Numeric(16, 2), nullable=True)
    bill_business_name = Column(String(160), nullable=True)
    bill_gstin = Column(String(15), nullable=True)
    discount_amount = Column(Float, default=0.0)
    discount_type = Column(String, default="none")  # percent, fixed, none
    discount_value = Column(Float, default=0.0)
    service_charge_amount = Column(Float, default=0.0)
    loyalty_points_redeemed = Column(Integer, default=0)
    loyalty_points_earned = Column(Integer, default=0)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    paid_at = Column(DateTime, nullable=True)
    razorpay_qr_id = Column(String, nullable=True)
    payment_transaction_id = Column(String, nullable=True)

    order_items = relationship("OrderItem", back_populates="order", cascade="all, delete-orphan")
    charges = relationship("OrderCharge", cascade="all, delete-orphan", order_by="OrderCharge.id")
    table = relationship("Table", back_populates="orders")
    customer = relationship("Customer", back_populates="orders")


class OrderItem(Base):
    __tablename__ = "order_items"

    id = Column(Integer, primary_key=True, index=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Float, nullable=False)
    subtotal = Column(Float, nullable=False)

    order = relationship("Order", back_populates="order_items")
    menu_item = relationship("MenuItem")


class Charge(Base):
    __tablename__ = "charges"

    id = Column(Integer, primary_key=True)
    cafe_id = Column(Integer, ForeignKey("cafes.id"), nullable=False)
    name = Column(String(80), nullable=False)
    type = Column(String(12), nullable=False)
    value = Column(Numeric(12, 2), nullable=False)
    applies_to = Column(String(12), nullable=False)
    active = Column(Boolean, nullable=False, default=False)


class OrderCharge(Base):
    __tablename__ = "order_charges"

    id = Column(Integer, primary_key=True)
    order_id = Column(Integer, ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(80), nullable=False)
    type = Column(String(12), nullable=False)
    rate = Column(Numeric(12, 2), nullable=False)
    amount = Column(Numeric(16, 2), nullable=False)


class EmailToken(Base):
    __tablename__ = "email_tokens"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    purpose = Column(String(12), nullable=False)
    token_hash = Column(String(64), nullable=False, unique=True)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)


class RefreshSession(Base):
    __tablename__ = "refresh_sessions"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    family = Column(String(64), nullable=False)
    token_hash = Column(String(64), nullable=False, unique=True)
    token_version = Column(Integer, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    used_at = Column(DateTime, nullable=True)
    revoked_at = Column(DateTime, nullable=True)

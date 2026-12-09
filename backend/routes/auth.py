from fastapi import APIRouter, HTTPException, status, Depends
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session
from database import get_db
from security import (
    bearer_scheme, create_access_token, verify_access_token,
    require_owner, hash_password, verify_password, get_owner_cafe_id
)
from typing import Optional
import hmac
import os
import models

router = APIRouter(prefix="/auth", tags=["Authentication"])


class LoginRequest(BaseModel):
    email: Optional[str] = None
    username: Optional[str] = None
    password: str


class RegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    cafe_name: Optional[str] = None


class SettingsUpdate(BaseModel):
    name: Optional[str] = None
    currency_symbol: Optional[str] = None
    upi_id: Optional[str] = None
    swipe_terminal_ip: Optional[str] = None
    swipe_terminal_port: Optional[int] = None
    swipe_terminal_type: Optional[str] = None
    razorpay_key_id: Optional[str] = None
    razorpay_key_secret: Optional[str] = None
    upi_integration_type: Optional[str] = None
    theme: Optional[str] = None
    nav_layout: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str


def _get_expected_owner_password(db: Session) -> str:
    env_pw = os.getenv("OWNER_PASSWORD")
    if env_pw:
        return env_pw
    cafe = db.query(models.Cafe).filter(models.Cafe.id == 1).first()
    if cafe and cafe.admin_password:
        return cafe.admin_password
    return os.getenv("ADMIN_PASSWORD", "admin123")


@router.get("/status")
def auth_status(db: Session = Depends(get_db)):
    user_count = (
        db.query(models.User)
        .filter(models.User.email.isnot(None), models.User.password_hash.isnot(None))
        .count()
    )
    return {"has_users": user_count > 0}


@router.post("/register", status_code=201)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    name = (payload.name or "").strip()
    identifier = (payload.email or "").strip().lower()
    password = payload.password or ""

    if not name:
        raise HTTPException(status_code=400, detail="Name is required")
    if not identifier or len(identifier) < 3:
        raise HTTPException(status_code=400, detail="Email or username must be at least 3 characters")
    if len(password) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters")

    existing = (
        db.query(models.User)
        .filter(func.lower(models.User.email) == identifier)
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email or username already exists")

    existing_users_count = (
        db.query(models.User)
        .filter(models.User.email.isnot(None), models.User.password_hash.isnot(None))
        .count()
    )

    if existing_users_count == 0:
        cafe = db.query(models.Cafe).filter(models.Cafe.id == 1).first()
        if not cafe:
            cafe = models.Cafe(
                id=1,
                name=(payload.cafe_name or "").strip() or "BrewStock Cafe",
                currency_symbol="₹",
                admin_password=os.getenv("OWNER_PASSWORD", "admin123"),
            )
            db.add(cafe)
            db.flush()
        elif (payload.cafe_name or "").strip():
            cafe.name = payload.cafe_name.strip()
    else:
        cafe = models.Cafe(
            name=(payload.cafe_name or "").strip() or f"{name}'s Cafe",
            currency_symbol="₹",
            admin_password=os.getenv("OWNER_PASSWORD", "admin123"),
        )
        db.add(cafe)
        db.flush()

    user = models.User(
        cafe_id=cafe.id,
        name=name,
        email=identifier,
        password_hash=hash_password(password),
        role="owner",
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(
        subject=user.email,
        user_id=user.id,
        name=user.name,
        role=user.role,
        cafe_id=user.cafe_id,
    )
    return {
        "authenticated": True,
        "token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "name": user.name,
            "email": user.email,
            "role": user.role,
            "cafe_id": user.cafe_id,
        },
    }


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    identifier = (payload.email or payload.username or "").strip().lower()

    if identifier:
        user = (
            db.query(models.User)
            .filter(func.lower(models.User.email) == identifier)
            .first()
        )
        if user and user.password_hash and verify_password(payload.password, user.password_hash):
            token = create_access_token(
                subject=user.email,
                user_id=user.id,
                name=user.name,
                role=user.role or "owner",
                cafe_id=user.cafe_id or 1,
            )
            return {
                "authenticated": True,
                "token": token,
                "token_type": "bearer",
                "user": {
                    "id": user.id,
                    "name": user.name,
                    "email": user.email,
                    "role": user.role or "owner",
                    "cafe_id": user.cafe_id or 1,
                },
            }
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password"
        )

    # Backwards-compatible owner password login when no identifier is supplied
    expected_password = _get_expected_owner_password(db)
    if hmac.compare_digest(payload.password, expected_password):
        token = create_access_token(subject="owner", name="Owner", role="owner", cafe_id=1)
        return {
            "authenticated": True,
            "token": token,
            "token_type": "bearer",
            "user": {
                "id": None,
                "name": "Owner",
                "email": "owner",
                "role": "owner",
                "cafe_id": 1,
            },
        }
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Incorrect password"
    )


@router.get("/verify-token")
def verify_token(
    token: Optional[str] = None,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
):
    raw_token = credentials.credentials if credentials and credentials.credentials else token
    payload = verify_access_token(raw_token or "")
    return {
        "valid": True,
        "user": {
            "id": payload.get("user_id"),
            "name": payload.get("name") or "Owner",
            "email": payload.get("sub") or "owner",
            "role": payload.get("role") or "owner",
            "cafe_id": payload.get("cafe_id") or 1,
        },
    }


@router.get("/me")
def get_me(current_user: dict = Depends(require_owner)):
    return {
        "id": current_user.get("user_id"),
        "name": current_user.get("name") or "Owner",
        "email": current_user.get("sub") or "owner",
        "role": current_user.get("role") or "owner",
        "cafe_id": current_user.get("cafe_id") or 1,
    }


@router.get("/settings")
def get_settings(
    cafe_id: int = 1,
    db: Session = Depends(get_db),
    owner: dict = Depends(require_owner),
):
    cafe_id = get_owner_cafe_id(owner)
    cafe = db.query(models.Cafe).filter(models.Cafe.id == cafe_id).first()
    if not cafe:
        # Create a default cafe if it doesn't exist
        cafe = models.Cafe(
            id=cafe_id,
            name="BrewStock Cafe",
            currency_symbol="₹",
            admin_password="admin123",
            upi_id="merchant@upi",
            swipe_terminal_ip="192.168.1.100",
            swipe_terminal_port=8080,
            swipe_terminal_type="simulated",
            nav_layout="top"
        )
        db.add(cafe)
        db.commit()
        db.refresh(cafe)
        
    return {
        "id": cafe.id,
        "name": cafe.name,
        "currency_symbol": cafe.currency_symbol or "₹",
        "upi_id": cafe.upi_id or "merchant@upi",
        "swipe_terminal_ip": cafe.swipe_terminal_ip or "192.168.1.100",
        "swipe_terminal_port": cafe.swipe_terminal_port or 8080,
        "swipe_terminal_type": cafe.swipe_terminal_type or "simulated",
        "razorpay_key_id": cafe.razorpay_key_id or "",
        "razorpay_key_secret": cafe.razorpay_key_secret or "",
        "upi_integration_type": cafe.upi_integration_type or "p2p",
        "theme": cafe.theme or "dark",
        "nav_layout": cafe.nav_layout or "top"
    }


@router.patch("/settings")
def update_settings(
    payload: SettingsUpdate,
    cafe_id: int = 1,
    db: Session = Depends(get_db),
    owner: dict = Depends(require_owner),
):
    cafe_id = get_owner_cafe_id(owner)
    cafe = db.query(models.Cafe).filter(models.Cafe.id == cafe_id).first()
    if not cafe:
        raise HTTPException(status_code=404, detail="Cafe not found")

    if payload.name is not None:
        cafe.name = payload.name
    if payload.currency_symbol is not None:
        cafe.currency_symbol = payload.currency_symbol
    if payload.upi_id is not None:
        cafe.upi_id = payload.upi_id
    if payload.swipe_terminal_ip is not None:
        cafe.swipe_terminal_ip = payload.swipe_terminal_ip
    if payload.swipe_terminal_port is not None:
        cafe.swipe_terminal_port = payload.swipe_terminal_port
    if payload.swipe_terminal_type is not None:
        cafe.swipe_terminal_type = payload.swipe_terminal_type

    if payload.razorpay_key_id is not None:
        cafe.razorpay_key_id = payload.razorpay_key_id
    if payload.razorpay_key_secret is not None:
        cafe.razorpay_key_secret = payload.razorpay_key_secret
    if payload.upi_integration_type is not None:
        cafe.upi_integration_type = payload.upi_integration_type
    if payload.theme is not None:
        cafe.theme = payload.theme
    if payload.nav_layout is not None:
        cafe.nav_layout = payload.nav_layout

    db.commit()
    db.refresh(cafe)
    return {
        "status": "success",
        "name": cafe.name,
        "currency_symbol": cafe.currency_symbol or "₹",
        "upi_id": cafe.upi_id or "merchant@upi",
        "swipe_terminal_ip": cafe.swipe_terminal_ip or "192.168.1.100",
        "swipe_terminal_port": cafe.swipe_terminal_port or 8080,
        "swipe_terminal_type": cafe.swipe_terminal_type or "simulated",
        "razorpay_key_id": cafe.razorpay_key_id or "",
        "razorpay_key_secret": cafe.razorpay_key_secret or "",
        "upi_integration_type": cafe.upi_integration_type or "p2p",
        "theme": cafe.theme or "dark",
        "nav_layout": cafe.nav_layout or "top"
    }


@router.post("/test-swipe-connection")
def test_swipe_connection(payload: SettingsUpdate, _: dict = Depends(require_owner)):
    import socket
    ip = payload.swipe_terminal_ip or "192.168.1.100"
    port = payload.swipe_terminal_port or 8080
    try:
        # Create socket connection to test if the port is reachable
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(1.5)
        s.connect((ip, port))
        s.close()
        return {"connected": True, "message": f"Connected to terminal at {ip}:{port}"}
    except Exception as e:
        return {"connected": False, "message": f"Failed to connect to {ip}:{port} - {str(e)}"}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    cafe_id: int = 1,
    db: Session = Depends(get_db),
    current_user: dict = Depends(require_owner),
):
    user_id = current_user.get("user_id")
    if user_id is not None:
        user = db.query(models.User).filter(models.User.id == user_id).first()
        if not user or not user.password_hash:
            raise HTTPException(status_code=404, detail="User not found")
        if not verify_password(payload.old_password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Incorrect old password"
            )
        user.password_hash = hash_password(payload.new_password)
        db.commit()
        return {"status": "success", "message": "Password updated successfully"}

    cafe = db.query(models.Cafe).filter(models.Cafe.id == cafe_id).first()
    if not cafe:
        raise HTTPException(status_code=404, detail="Cafe not found")

    expected_password = _get_expected_owner_password(db)
    if not hmac.compare_digest(payload.old_password, expected_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect old password"
        )

    cafe.admin_password = payload.new_password
    db.commit()
    return {"status": "success", "message": "Password updated successfully"}

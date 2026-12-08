from fastapi import APIRouter, HTTPException, status, Depends
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel
from sqlalchemy.orm import Session
from database import get_db
from security import bearer_scheme, create_access_token, verify_access_token, require_owner
from typing import Optional
import hmac
import os
import models

router = APIRouter(prefix="/auth", tags=["Authentication"])


class LoginRequest(BaseModel):
    password: str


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


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    expected_password = _get_expected_owner_password(db)

    if hmac.compare_digest(payload.password, expected_password):
        token = create_access_token(subject="owner")
        return {
            "authenticated": True,
            "token": token,
            "token_type": "bearer",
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
    verify_access_token(raw_token or "")
    return {"valid": True}


@router.get("/settings")
def get_settings(
    cafe_id: int = 1,
    db: Session = Depends(get_db),
    _: dict = Depends(require_owner),
):
    cafe = db.query(models.Cafe).filter(models.Cafe.id == cafe_id).first()
    if not cafe:
        # Create a default cafe if it doesn't exist
        cafe = models.Cafe(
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
    _: dict = Depends(require_owner),
):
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
    _: dict = Depends(require_owner),
):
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

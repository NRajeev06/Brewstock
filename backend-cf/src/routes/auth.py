import logging
import re
import secrets
import time
from datetime import datetime, timedelta
from functools import lru_cache

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import models
from account_service import change_credentials, digest, find_email, issue_email_token, lock_user, redeem_email_token, revoke_sessions
from database import get_db
from email_service import EmailUnavailable, email_available, email_service
from rate_limits import enforce, enforce_email, setting
from security import (access_lifetime, create_access_token, hash_password, password_hasher, require_account,
                      read_signed_claims, require_owner, sign_claims, unauthorized, user_info, verify_password)

router = APIRouter(prefix="/auth", tags=["Authentication"])
REGISTRATION_ISSUER = "brewstock-registration"
GENERIC_EMAIL = {"message": "If the account can receive this email, we’ll send a link shortly."}


def normalized_email(value: str) -> str:
    email = value.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email, flags=re.ASCII) or len(email) > 254:
        raise HTTPException(400, "Enter a valid email address.")
    return email


class EmailRequest(BaseModel):
    email: str = Field(max_length=254)


class LoginRequest(EmailRequest):
    password: str = Field(max_length=128)


class TokenRequest(BaseModel):
    token: str = Field(min_length=32, max_length=200)


class PasswordTokenRequest(TokenRequest):
    password: str = Field(max_length=128)


class RegistrationRequest(BaseModel):
    token: str = Field(min_length=32, max_length=2048)
    name: str = Field(max_length=100)
    cafe_name: str = Field(max_length=160)
    password: str = Field(max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=32, max_length=200)


class ChangePasswordRequest(BaseModel):
    old_password: str = Field(max_length=128)
    new_password: str = Field(max_length=128)


@lru_cache(maxsize=1)
def dummy_password_hash():
    return password_hasher().hash(secrets.token_urlsafe(32))


def issue_session(db, user, family=None, expiry=None):
    token = secrets.token_urlsafe(32)
    family = family or secrets.token_urlsafe(24)
    expiry = expiry or datetime.utcnow() + timedelta(days=setting("REFRESH_TOKEN_DAYS", 14))
    db.add(models.RefreshSession(user_id=user.id, family=family, token_hash=digest(token),
                                  token_version=user.token_version or 0, expires_at=expiry))
    return {"authenticated": True, "token": create_access_token(user, family), "token_type": "bearer",
            "refresh_token": token, "expires_in": access_lifetime(), "user": user_info(user)}


@router.post("/login")
async def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = normalized_email(payload.email)
    await enforce(request, "login", 5, 60, digest(email), ip_budget=(50, 60))
    # Verify against a dummy hash for unknown or legacy accounts.
    user = find_email(db, email, lock=True)
    now = datetime.utcnow()
    stored = user.password_hash if user and user.password_hash and user.password_hash.startswith("$argon2id$") else None
    valid = verify_password(payload.password, stored or dummy_password_hash())
    locked = user and user.locked_until and user.locked_until > now
    if user and stored and valid and not locked and user.is_active and user.email_verified_at and user.role in ("owner", "staff"):
        user.failed_login_count = 0
        user.locked_until = None
        if password_hasher().check_needs_rehash(stored):
            user.password_hash = password_hasher().hash(payload.password)
        session = issue_session(db, user)
        db.commit()
        response.headers["Cache-Control"] = "no-store"
        return session

    if user and not locked and user.is_active:
        count = (user.failed_login_count or 0) + 1
        user.failed_login_count = count
        threshold = setting("LOGIN_LOCKOUT_FAILURES", 5)
        if count >= threshold:
            seconds = min(setting("LOGIN_LOCKOUT_MAX_SECONDS", 900),
                          setting("LOGIN_LOCKOUT_BASE_SECONDS", 60) * 2 ** min(20, count - threshold))
            user.locked_until = now + timedelta(seconds=seconds)
        db.commit()
    raise HTTPException(401, "Email or password is incorrect, or this account is unavailable.",
                        headers={"WWW-Authenticate": "Bearer"})


@router.post("/refresh")
async def refresh(payload: RefreshRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    await enforce(request, "refresh", 120, 60)
    token_hash = digest(payload.refresh_token)
    found = db.query(models.RefreshSession.user_id).filter_by(token_hash=token_hash).first()
    user = lock_user(db, found.user_id) if found else None
    row = db.query(models.RefreshSession).filter_by(token_hash=token_hash).with_for_update().first() if user else None
    if (not row or row.revoked_at or row.expires_at <= datetime.utcnow() or not user.is_active
            or not user.email_verified_at or row.token_version != (user.token_version or 0)):
        raise unauthorized()
    if row.used_at:
        revoke_sessions(db, user.id, row.family)
        db.commit()
        raise unauthorized()
    row.used_at = datetime.utcnow()
    session = issue_session(db, user, row.family, row.expires_at)
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return session


@router.post("/logout", status_code=204)
async def logout(account=Depends(require_account), db: Session = Depends(get_db)):
    lock_user(db, account["user_id"])
    revoke_sessions(db, account["user_id"], account["family"])
    db.commit()


async def send_link(to, purpose, token):
    try:
        await email_service.send_link(to, purpose, token)
    except EmailUnavailable:
        logging.getLogger("brewstock.email").warning("Account email delivery failed for purpose %s", purpose)


async def request_email(payload, purpose, request, tasks, db):
    email = normalized_email(payload.email)
    await enforce_email(request, purpose, digest(email))
    user = find_email(db, email, lock=True)
    if user and user.is_active and ((purpose == "verify" and not user.email_verified_at and user.password_hash)
                                    or (purpose == "reset" and user.email_verified_at)):
        token = issue_email_token(db, user, purpose)
        db.commit()
        tasks.add_task(send_link, user.email, purpose, token)
    return GENERIC_EMAIL


@router.post("/register", status_code=202)
async def register(payload: EmailRequest, request: Request):
    email = normalized_email(payload.email)
    if not email_available():
        raise HTTPException(503, "Registration email is temporarily unavailable.")
    await enforce_email(request, "registration", digest(email))
    token = sign_claims({"iss": REGISTRATION_ISSUER, "sub": email,
                         "exp": int(time.time()) + setting("VERIFY_TOKEN_HOURS", 24) * 3600})
    try:
        await email_service.send_link(email, "registration", token)
    except EmailUnavailable:
        logging.getLogger("brewstock.email").warning("Registration email could not be delivered")
        raise HTTPException(503, "Registration email is temporarily unavailable.") from None
    return {"message": "Check your email for a verification link to finish creating your workspace."}


@router.post("/complete-registration", status_code=201)
async def complete_registration(payload: RegistrationRequest, request: Request, db: Session = Depends(get_db)):
    await enforce(request, "token", 10, 60, digest(payload.token), ip_budget=(60, 60))
    try:
        email = normalized_email(read_signed_claims(payload.token, REGISTRATION_ISSUER)["sub"])
    except (ValueError, KeyError, TypeError, AttributeError, UnicodeError, OverflowError, HTTPException):
        raise HTTPException(400, "This verification link is invalid or expired.") from None
    name, cafe_name = payload.name.strip(), payload.cafe_name.strip()
    if not name or not cafe_name:
        raise HTTPException(400, "Enter your name and workspace name.")
    if find_email(db, email):
        raise HTTPException(409, "This email already has a BrewStock account. Sign in or reset your password.")
    cafe = models.Cafe(name=cafe_name)
    user = models.User(cafe=cafe, name=name, email=email, role="owner", is_active=True,
                       email_verified_at=datetime.utcnow(), password_hash=hash_password(payload.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if find_email(db, email):
            raise HTTPException(409, "This email already has a BrewStock account. Sign in or reset your password.") from None
        raise
    return {"message": "Email verified and workspace created. You can sign in now."}


@router.post("/resend-verification", status_code=202)
async def resend(payload: EmailRequest, request: Request, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    return await request_email(payload, "verify", request, tasks, db)


@router.post("/forgot-password", status_code=202)
async def forgot(payload: EmailRequest, request: Request, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    return await request_email(payload, "reset", request, tasks, db)


@router.post("/verify-email")
async def verify(payload: TokenRequest, request: Request, db: Session = Depends(get_db)):
    await enforce(request, "token", 10, 60, digest(payload.token), ip_budget=(60, 60))
    user = redeem_email_token(db, payload.token, "verify")
    user.email = user.email.strip().lower()
    user.email_verified_at = datetime.utcnow()
    db.commit()
    return {"message": "Email verified. You can sign in."}


@router.post("/reset-password")
async def reset(payload: PasswordTokenRequest, request: Request, db: Session = Depends(get_db)):
    await enforce(request, "token", 10, 60, digest(payload.token), ip_budget=(60, 60))
    user = redeem_email_token(db, payload.token, "reset")
    change_credentials(db, user, hash_password(payload.password))
    db.commit()
    return {"message": "Password reset. Sign in with your new password."}


@router.post("/accept-invite")
async def accept(payload: PasswordTokenRequest, request: Request, db: Session = Depends(get_db)):
    await enforce(request, "token", 10, 60, digest(payload.token), ip_budget=(60, 60))
    user = redeem_email_token(db, payload.token, "invite")
    change_credentials(db, user, hash_password(payload.password))
    user.email_verified_at = datetime.utcnow()
    db.commit()
    return {"message": "Account ready. You can sign in."}


@router.get("/me")
@router.get("/verify-token")
async def get_me(account=Depends(require_account)):
    return {"valid": True, "user": {key: account[key] for key in ("id", "name", "email", "role", "cafe_id")}}


@router.post("/change-password")
async def change_password(payload: ChangePasswordRequest, account=Depends(require_account), db: Session = Depends(get_db)):
    user = lock_user(db, account["user_id"])
    if not verify_password(payload.old_password, user.password_hash or ""):
        raise HTTPException(400, "Current password is incorrect.")
    change_credentials(db, user, hash_password(payload.new_password))
    db.commit()
    return {"message": "Password changed. Sign in with your new password."}


class SettingsUpdate(BaseModel):
    name: str | None = None
    currency_symbol: str | None = None
    swipe_terminal_ip: str | None = None
    swipe_terminal_port: int | None = Field(default=None, ge=1, le=65535)
    swipe_terminal_type: str | None = None
    theme: str | None = None
    nav_layout: str | None = None
    business_name: str | None = Field(default=None, max_length=160)
    gstin: str | None = Field(default=None, max_length=15)


def cafe_for(db, account):
    cafe = db.get(models.Cafe, account["cafe_id"])
    if cafe is None:
        raise HTTPException(404, "Café not found.")
    return cafe


def display_settings(cafe):
    return {"id": cafe.id, "name": cafe.name, "currency_symbol": cafe.currency_symbol or "₹",
            "theme": cafe.theme or "dark", "nav_layout": cafe.nav_layout or "top",
            "swipe_terminal_type": cafe.swipe_terminal_type or "simulated"}


@router.get("/workspace")
async def workspace(account=Depends(require_account), db: Session = Depends(get_db)):
    return display_settings(cafe_for(db, account))


def owner_settings(cafe):
    return {**display_settings(cafe), "swipe_terminal_ip": cafe.swipe_terminal_ip,
            "swipe_terminal_port": cafe.swipe_terminal_port, "business_name": cafe.business_name, "gstin": cafe.gstin}


@router.get("/settings")
async def get_settings(account=Depends(require_owner), db: Session = Depends(get_db)):
    return owner_settings(cafe_for(db, account))


@router.patch("/settings")
async def update_settings(payload: SettingsUpdate, account=Depends(require_owner), db: Session = Depends(get_db)):
    cafe = cafe_for(db, account)
    values = payload.model_dump(exclude_unset=True)
    if "gstin" in values:
        gstin = (values["gstin"] or "").strip().upper()
        if gstin and not re.fullmatch(r"[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]", gstin):
            raise HTTPException(400, "Enter a valid 15-character GSTIN.")
        values["gstin"] = gstin or None
    if "business_name" in values:
        values["business_name"] = (values["business_name"] or "").strip() or None
    for field, value in values.items():
        if value is not None or field in {"business_name", "gstin"}:
            setattr(cafe, field, value)
    db.commit()
    return owner_settings(cafe)


@router.post("/test-swipe-connection")
async def test_swipe_connection(payload: SettingsUpdate, _: dict = Depends(require_owner)):
    import socket

    try:
        with socket.create_connection((payload.swipe_terminal_ip or "192.168.1.100",
                                       payload.swipe_terminal_port or 8080), timeout=1.5):
            return {"connected": True, "message": "Terminal is reachable."}
    except OSError:
        return {"connected": False, "message": "Could not reach the terminal."}

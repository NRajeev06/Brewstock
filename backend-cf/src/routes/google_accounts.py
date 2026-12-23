from datetime import datetime
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from workers import fetch

import models
from account_service import digest, find_email
from database import get_db
from rate_limits import enforce
from routes.auth import dummy_password_hash, issue_session, normalized_email
from security import ROLES, verify_password
from worker_config import getenv, valid_origin

router = APIRouter(prefix="/auth/google", tags=["Authentication"])


class GoogleCode(BaseModel):
    code: str = Field(min_length=1, max_length=2048)
    verifier: str = Field(pattern=r"^[A-Za-z0-9._~-]{43,128}$")
    password: str | None = Field(default=None, max_length=128)


def configuration():
    client_id, secret = getenv("GOOGLE_CLIENT_ID"), getenv("GOOGLE_CLIENT_SECRET")
    if not client_id or not secret:
        return None
    return client_id, secret, valid_origin(getenv("FRONTEND_URL", "")) + "/google-sign-in"


def rejected():
    return HTTPException(401, "Google sign-in could not be completed. Use your BrewStock password or link Google first.")


@router.get("/config")
async def google_config():
    config = configuration()
    return {"enabled": True, "client_id": config[0], "redirect_uri": config[2]} if config else {"enabled": False}


async def identify_google_account(payload: GoogleCode, request: Request):
    config = configuration()
    if not config:
        raise HTTPException(503, "Google sign-in is unavailable.")
    await enforce(request, "google", 10, 60)
    client_id, secret, redirect_uri = config
    form = urlencode({"client_id": client_id, "client_secret": secret, "redirect_uri": redirect_uri,
                      "grant_type": "authorization_code", "code": payload.code, "code_verifier": payload.verifier})
    try:
        response = await fetch("https://oauth2.googleapis.com/token", method="POST", redirect="error",
                               headers={"Content-Type": "application/x-www-form-urlencoded"}, body=form)
        if not response.ok:
            raise rejected()
        token = (await response.json()).get("access_token")
        if not isinstance(token, str) or not token:
            raise rejected()
        profile_response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", redirect="error",
                                       headers={"Authorization": "Bearer " + token})
        if not profile_response.ok:
            raise rejected()
        profile = await profile_response.json()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, "Google sign-in is temporarily unavailable.") from None
    subject, email = profile.get("sub"), profile.get("email")
    if (profile.get("email_verified") is not True or not isinstance(subject, str)
            or not 1 <= len(subject) <= 255 or not isinstance(email, str)):
        raise rejected()
    try:
        email = normalized_email(email)
    except HTTPException:
        raise rejected() from None
    if payload.password is not None:
        await enforce(request, "login", 5, 60, digest(email), include_ip=False)
    return subject, email, payload.password


def available(user):
    return bool(user and user.is_active and user.email_verified_at and user.role in ROLES
                and (not user.locked_until or user.locked_until <= datetime.utcnow()))


@router.post("/sign-in")
async def google_sign_in(
    response: Response,
    identity: tuple[str, str, str | None] = Depends(identify_google_account),
    db: Session = Depends(get_db),
):
    subject, email, password = identity
    if password is None:
        user = db.query(models.User).join(models.GoogleAccount, models.GoogleAccount.user_id == models.User.id).filter(
            models.GoogleAccount.subject == subject,
        ).with_for_update(of=models.User).first()
    else:
        # Initial linking requires both the Google identity and the current BrewStock password.
        user = find_email(db, email, lock=True)
        stored = user.password_hash if user and user.password_hash else None
        if not verify_password(password, stored or dummy_password_hash()) or not stored or not available(user):
            raise rejected()
        link = db.get(models.GoogleAccount, user.id)
        if link is not None and link.subject != subject:
            raise HTTPException(409, "This BrewStock account already has a linked Google account.")
        if link is None:
            db.add(models.GoogleAccount(user_id=user.id, subject=subject))

    if not available(user):
        raise rejected()
    session = issue_session(db, user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This Google account could not be linked.") from None
    response.headers["Cache-Control"] = "no-store"
    return session

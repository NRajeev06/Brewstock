import base64
import hashlib
import hmac
import json
from worker_config import getenv
import time
from functools import lru_cache
from datetime import datetime

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

import models
from database import get_db
from rate_limits import enforce, setting

bearer_scheme = HTTPBearer(auto_error=False)
ROLES = ("owner", "staff")


@lru_cache(maxsize=1)
def password_hasher():
    return PasswordHasher(time_cost=max(2, setting("ARGON2_TIME_COST", 2)),
                          memory_cost=max(19456, setting("ARGON2_MEMORY_KIB", 19456)), parallelism=1)


def check_password_strength(password: str):
    common = {"password123", "password1234", "1234567890", "qwerty12345", "letmein123", "admin12345"}
    if not 10 <= len(password) <= 128 or not password.strip() or len(set(password.casefold())) < 4 or password.casefold() in common:
        raise HTTPException(400, "Choose a stronger password of 10 to 128 characters.")


def hash_password(password):
    check_password_strength(password)
    return password_hasher().hash(password)


def verify_password(password, stored_hash):
    try:
        return password_hasher().verify(stored_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def jwt_secret():
    secret = getenv("JWT_SECRET", "")
    if len(secret.encode()) < 32:
        raise RuntimeError("Configure JWT_SECRET with at least 32 bytes of random data.")
    return secret.encode()


def encode(value):
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode("ascii")


def decode(value):
    if not value or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_" for c in value):
        raise ValueError("Invalid token encoding")
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def unauthorized():
    return HTTPException(401, "Sign in to continue.", headers={"WWW-Authenticate": "Bearer"})


def access_lifetime():
    return min(30, max(15, setting("ACCESS_TOKEN_MINUTES", 20))) * 60


def sign_claims(claims):
    header = encode(b'{"alg":"HS256","typ":"JWT"}')
    payload = encode(json.dumps(claims, separators=(",", ":")).encode())
    signature = hmac.digest(jwt_secret(), f"{header}.{payload}".encode("ascii"), "sha256")
    return f"{header}.{payload}.{encode(signature)}"


def read_signed_claims(token, issuer):
    if len(token) > 2048:
        raise ValueError("Token is too long")
    header, payload, signature = token.split(".")
    if json.loads(decode(header)) != {"alg": "HS256", "typ": "JWT"}:
        raise ValueError
    expected = hmac.digest(jwt_secret(), f"{header}.{payload}".encode("ascii"), "sha256")
    if not hmac.compare_digest(decode(signature), expected):
        raise ValueError
    claims = json.loads(decode(payload))
    if (claims["iss"] != issuer or type(claims["exp"]) is not int or time.time() >= claims["exp"]):
        raise ValueError
    return claims


def create_access_token(user, family):
    now = int(time.time())
    return sign_claims({"iss": "brewstock", "sub": str(user.id), "ver": user.token_version or 0,
                        "sid": family, "iat": now, "exp": now + access_lifetime()})


def verify_access_token(token):
    try:
        claims = read_signed_claims(token, "brewstock")
        if not isinstance(claims["sid"], str) or type(claims["ver"]) is not int:
            raise ValueError
        return {**claims, "user_id": int(claims["sub"])}
    except (ValueError, KeyError, TypeError, UnicodeError, OverflowError):
        raise unauthorized() from None


def user_info(user):
    return {"id": user.id, "name": user.name, "email": user.email, "role": user.role, "cafe_id": user.cafe_id}


async def get_optional_owner(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> dict | None:
    if credentials is None:
        if request.headers.get("authorization"):
            raise unauthorized()
        return None
    claims = verify_access_token(credentials.credentials)
    user = db.get(models.User, claims["user_id"])
    if (not user or not user.is_active or not user.email_verified_at or user.role not in ROLES
            or claims["ver"] != (user.token_version or 0)):
        raise unauthorized()
    session = db.query(models.RefreshSession.id).filter_by(
        user_id=user.id, family=claims["sid"], token_version=claims["ver"], used_at=None, revoked_at=None,
    ).filter(models.RefreshSession.expires_at > datetime.utcnow()).first()
    if session is None:
        raise unauthorized()
    await enforce(request, "authenticated", 120, 60, str(user.id), include_ip=False)
    return {**user_info(user), "user_id": user.id, "family": claims["sid"]}


async def require_account(owner: dict | None = Depends(get_optional_owner)):
    if owner is None:
        raise unauthorized()
    return owner


def require_role(*roles):
    async def check(account: dict = Depends(require_account)):
        if account["role"] not in roles:
            raise HTTPException(403, "Your role cannot perform this action.")
        return account
    return check


require_owner = require_role("owner")


def get_owner_cafe_id(owner: dict) -> int:
    return owner["cafe_id"]

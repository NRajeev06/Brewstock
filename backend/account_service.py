import hashlib
import secrets
from datetime import datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import func

import models
from rate_limits import setting

PURPOSE_HOURS = {"verify": ("VERIFY_TOKEN_HOURS", 24), "reset": ("RESET_TOKEN_HOURS", 1),
                 "invite": ("INVITE_TOKEN_HOURS", 24)}


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def find_email(db, email, lock=False):
    query = db.query(models.User).filter(func.lower(models.User.email) == email)
    if lock:
        query = query.with_for_update()
    return query.first()


def lock_user(db, user_id):
    return db.query(models.User).filter_by(id=user_id).populate_existing().with_for_update().first()


def issue_email_token(db, user, purpose):
    now = datetime.utcnow()
    variants = ("verify", "invite") if purpose == "invite" else (purpose,)
    db.query(models.EmailToken).filter(models.EmailToken.user_id == user.id, models.EmailToken.used_at.is_(None),
                                       models.EmailToken.purpose.in_(variants)).update({"used_at": now})
    token = secrets.token_urlsafe(32)
    name, hours = PURPOSE_HOURS[purpose]
    db.add(models.EmailToken(user_id=user.id, purpose=purpose, token_hash=digest(token),
                             expires_at=now + timedelta(hours=setting(name, hours))))
    return token


def redeem_email_token(db, token, purpose):
    token_hash = digest(token)
    entry = db.query(models.EmailToken.user_id).filter_by(purpose=purpose, token_hash=token_hash).first()
    user = lock_user(db, entry.user_id) if entry else None
    row = db.query(models.EmailToken).filter_by(purpose=purpose, token_hash=token_hash).with_for_update().first() if user else None
    if not row or row.used_at or row.expires_at <= datetime.utcnow() or not user.is_active:
        raise HTTPException(400, "This link is expired, invalid, or already used.")
    row.used_at = datetime.utcnow()
    return user


def revoke_sessions(db, user_id, family=None):
    query = db.query(models.RefreshSession).filter_by(user_id=user_id, revoked_at=None)
    if family is not None:
        query = query.filter_by(family=family)
    query.update({"revoked_at": datetime.utcnow()})


def change_credentials(db, user, new_hash):
    user.password_hash = new_hash
    user.token_version = (user.token_version or 0) + 1
    user.failed_login_count = 0
    user.locked_until = None
    revoke_sessions(db, user.id)

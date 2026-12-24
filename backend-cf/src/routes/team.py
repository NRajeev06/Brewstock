from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import models
from account_service import digest, find_email, issue_email_token, revoke_sessions
from database import get_db
from rate_limits import enforce_email
from routes.auth import normalized_email, send_link
from security import require_owner, user_info

router = APIRouter(prefix="/team", tags=["Team"], dependencies=[Depends(require_owner)])


class InviteRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(max_length=254)


class TeamUpdate(BaseModel):
    role: str | None = None
    is_active: bool | None = None


def team_info(user):
    return {**user_info(user), "is_active": bool(user.is_active), "verified": user.email_verified_at is not None}


def lock_cafe(db, cafe_id):
    db.query(models.Cafe.id).filter_by(id=cafe_id).with_for_update().one()


@router.get("/")
async def list_team(owner=Depends(require_owner), db: Session = Depends(get_db)):
    return [team_info(user) for user in db.query(models.User).filter_by(cafe_id=owner["cafe_id"]).order_by(models.User.id)]


@router.post("/invite", status_code=202)
async def invite(payload: InviteRequest, request: Request, tasks: BackgroundTasks,
           owner=Depends(require_owner), db: Session = Depends(get_db)):
    cafe_id = owner["cafe_id"]
    email = normalized_email(payload.email)
    await enforce_email(request, "invite", digest(email))
    if not payload.name.strip():
        raise HTTPException(400, "Enter a name.")
    lock_cafe(db, cafe_id)
    user = find_email(db, email, lock=True)
    if user and (user.cafe_id != cafe_id or user.email_verified_at or not user.is_active or user.role != "staff"):
        raise HTTPException(409, "That account cannot be invited.")
    if user is None:
        user = models.User(cafe_id=cafe_id, email=email, name=payload.name.strip(), role="staff", is_active=True)
        db.add(user)
    try:
        db.flush()
        token = issue_email_token(db, user, "invite")
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That account cannot be invited.") from None
    tasks.add_task(send_link, email, "invite", token)
    return {"message": "Invitation queued."}


@router.patch("/{user_id}")
async def update_member(user_id: int, payload: TeamUpdate, owner=Depends(require_owner), db: Session = Depends(get_db)):
    from datetime import datetime

    cafe_id = owner["cafe_id"]
    lock_cafe(db, cafe_id)
    user = db.query(models.User).filter_by(id=user_id, cafe_id=cafe_id).with_for_update().first()
    if user is None:
        raise HTTPException(404, "Team member not found.")
    if payload.role is not None and payload.role not in ("owner", "staff"):
        raise HTTPException(400, "Choose owner or staff.")
    role = payload.role if payload.role is not None else user.role
    active = payload.is_active if payload.is_active is not None else bool(user.is_active)
    if role == "owner" and not user.email_verified_at:
        raise HTTPException(400, "The account must be verified before promotion.")
    if user.role == "owner" and user.email_verified_at and user.is_active and (role != "owner" or not active):
        another_owner = db.query(models.User.id).filter(
            models.User.cafe_id == cafe_id, models.User.id != user.id, models.User.role == "owner",
            models.User.is_active.is_(True), models.User.email_verified_at.isnot(None),
        ).first()
        if not another_owner:
            raise HTTPException(409, "Keep at least one verified, active owner.")
    if role != user.role or active != bool(user.is_active):
        user.role = role
        user.is_active = active
        user.token_version = (user.token_version or 0) + 1
        revoke_sessions(db, user.id)
        if not active:
            db.query(models.EmailToken).filter_by(user_id=user.id, used_at=None).update({"used_at": datetime.utcnow()})
    db.commit()
    return team_info(user)

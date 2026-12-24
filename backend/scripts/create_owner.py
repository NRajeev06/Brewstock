import argparse
from datetime import datetime
from getpass import getpass

from fastapi import HTTPException

import models
from account_service import change_credentials, find_email, issue_email_token
from database import SessionLocal
from email_service import EmailUnavailable, email_service
from routes.auth import normalized_email
from security import hash_password


def main():
    parser = argparse.ArgumentParser(description="Create or recover an account for an existing café.")
    parser.add_argument("--cafe-id", required=True, type=int)
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--mark-verified", action="store_true",
                        help="Break-glass only. Use after independently confirming ownership of the email.")
    args = parser.parse_args()
    try:
        email = normalized_email(args.email)
        password = getpass("New owner password: ")
        if password != getpass("Confirm password: "):
            parser.error("Passwords do not match.")
        password_hash = hash_password(password)
    except HTTPException as error:
        parser.error(str(error.detail))

    with SessionLocal() as db:
        if not db.query(models.Cafe.id).filter_by(id=args.cafe_id).with_for_update().first():
            parser.error("That café does not exist.")
        user = find_email(db, email, lock=True)
        if user and (user.cafe_id != args.cafe_id or user.role != "owner"):
            parser.error("Email already belongs to a different account.")
        if user is None:
            user = models.User(cafe_id=args.cafe_id, name=args.name, email=email, role="owner", is_active=True)
            db.add(user)
            db.flush()
        user.email = email
        user.name = args.name
        user.is_active = True
        change_credentials(db, user, password_hash)
        if args.mark_verified:
            user.email_verified_at = datetime.utcnow()
            db.query(models.EmailToken).filter_by(user_id=user.id, used_at=None).update({"used_at": datetime.utcnow()})
            db.commit()
            print("Owner verified using the break-glass option.")
            return
        # A recovery of an already verified owner does not revoke their email verification.
        token = issue_email_token(db, user, "verify")
        db.commit()
        try:
            email_service.send_link(email, "verify", token)
        except EmailUnavailable:
            parser.exit(1, "Owner saved. Configure email and use Send verification again or the break-glass option.\n")
        print("Owner saved. Email verification link sent.")


if __name__ == "__main__":
    main()

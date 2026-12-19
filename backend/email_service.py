import logging
import os
from typing import Protocol
from urllib.parse import quote, urlsplit

import httpx


class EmailService(Protocol):
    def send_link(self, to: str, purpose: str, token: str) -> None: ...


class EmailUnavailable(Exception):
    pass


class LinkEmailService:
    def send_link(self, to: str, purpose: str, token: str) -> None:
        mode = os.getenv("EMAIL_MODE", "resend")
        base = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
        url = urlsplit(base)
        dev = mode == "development" and os.getenv("APP_ENV") == "development"
        if not url.hostname or url.username or url.query or url.fragment or url.path or (
            url.scheme != "https" and not (dev and url.scheme == "http" and url.hostname in {"localhost", "127.0.0.1"})
        ):
            raise EmailUnavailable("Configure FRONTEND_URL.")
        route = {"verify": "verify-email", "reset": "reset-password", "invite": "accept-invite"}[purpose]
        link = f"{base}/{route}#token={quote(token, safe='')}"
        if dev:
            logging.getLogger("brewstock.development").warning("Development-only %s link: %s", purpose, link)
            return

        api_key, sender = os.getenv("EMAIL_API_KEY"), os.getenv("EMAIL_FROM")
        if mode != "resend" or not api_key or not sender:
            raise EmailUnavailable("Configure the email provider.")
        try:
            response = httpx.post("https://api.resend.com/emails", headers={"Authorization": f"Bearer {api_key}"},
                                  json={"from": sender, "to": [to], "subject": f"BrewStock account {purpose}",
                                        "text": f"Open this link to continue in BrewStock:\n\n{link}"}, timeout=8)
            response.raise_for_status()
        except httpx.HTTPError:
            raise EmailUnavailable("The email provider could not accept the message.") from None


email_service: EmailService = LinkEmailService()

from typing import Protocol
from urllib.parse import quote

from workers import fetch

from worker_config import getenv, request_env, valid_origin


class EmailService(Protocol):
    async def send_link(self, to: str, purpose: str, token: str) -> None: ...


class EmailUnavailable(Exception):
    pass


class LinkEmailService:
    async def send_link(self, to: str, purpose: str, token: str) -> None:
        import json

        base = valid_origin(getenv("FRONTEND_URL", ""))
        route = {"verify": "verify-email", "reset": "reset-password", "invite": "accept-invite"}[purpose]
        link = f"{base}/{route}#token={quote(token, safe='')}"
        key, sender = getenv("EMAIL_API_KEY"), getenv("EMAIL_FROM")
        mock = getattr(request_env.get(), "STAGING_MAIL", None) if getenv("APP_ENV") == "staging" else None
        if mock:
            # The simulator receives the same mail payload over a private service binding.
            payload = json.dumps({"to": [to], "subject": f"BrewStock account {purpose}", "text": link})
            from workers import Request
            request = Request("https://staging-mail.internal/messages", method="POST", body=payload)
            try:
                response = await mock.fetch(request.js_object)
            except Exception:
                raise EmailUnavailable("Staging mail service unavailable.") from None
            if not response.ok:
                raise EmailUnavailable("Staging mail was rejected.")
            return

        if not key or not sender or not base.startswith("https://"):
            raise EmailUnavailable("Configure HTTPS and the email provider.")
        payload = json.dumps({"from": sender, "to": [to], "subject": f"BrewStock account {purpose}",
                              "text": f"Open this link to continue in BrewStock:\n\n{link}"})
        try:
            response = await fetch("https://api.resend.com/emails", method="POST", redirect="error",
                                   headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                                   body=payload)
        except Exception:
            raise EmailUnavailable("The email provider is unavailable.") from None
        if not response.ok:
            raise EmailUnavailable("The email provider declined the message.")


email_service: EmailService = LinkEmailService()

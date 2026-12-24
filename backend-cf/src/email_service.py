import json
from typing import Protocol
from urllib.parse import quote

from workers import fetch

from worker_config import getenv, request_env, valid_origin


class EmailService(Protocol):
    async def send_link(self, to: str, purpose: str, token: str) -> None: ...


class EmailUnavailable(Exception):
    pass


def staging_mail():
    if getenv("APP_ENV") == "staging":
        return getattr(request_env.get(None), "STAGING_MAIL", None)
    return None


def email_available():
    if staging_mail():
        return True
    return bool(
        getenv("EMAIL_API_KEY") and getenv("EMAIL_FROM")
        and getenv("FRONTEND_URL", "").startswith("https://")
    )


class LinkEmailService:
    async def send_link(self, to: str, purpose: str, token: str) -> None:
        base = valid_origin(getenv("FRONTEND_URL", ""))
        route = {"verify": "verify-email", "reset": "reset-password", "invite": "accept-invite",
                 "registration": "complete-registration"}[purpose]
        link = f"{base}/{route}#token={quote(token, safe='')}"
        key, sender = getenv("EMAIL_API_KEY"), getenv("EMAIL_FROM")
        mock = staging_mail()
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

        if not email_available():
            raise EmailUnavailable("Configure HTTPS and the email provider.")
        subject = "Verify your BrewStock email" if purpose == "registration" else f"BrewStock account {purpose}"
        text = f"Open this link to continue in BrewStock:\n\n{link}"
        headers = {"Content-Type": "application/json", "api-key": key}
        message = {"sender": {"email": sender, "name": "BrewStock"}, "to": [{"email": to}],
                   "subject": subject, "textContent": text, "tags": ["brewstock-account"]}
        try:
            response = await fetch("https://api.brevo.com/v3/smtp/email", method="POST", redirect="error",
                                   headers=headers, body=json.dumps(message))
        except Exception:
            raise EmailUnavailable("The email provider is unavailable.") from None
        if not response.ok:
            raise EmailUnavailable("The email provider declined the message.")


email_service: EmailService = LinkEmailService()

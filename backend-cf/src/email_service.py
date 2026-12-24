import json
import logging
from typing import Protocol
from urllib.parse import quote

from workers import Request, fetch

from worker_config import getenv, request_env, valid_origin

logger = logging.getLogger("brewstock.email")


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
        key = getenv("EMAIL_API_KEY", "").strip()
        sender = getenv("EMAIL_FROM", "").strip()
        mock = staging_mail()
        if mock:
            # The simulator receives the same mail payload over a private service binding.
            payload = json.dumps({"to": [to], "subject": f"BrewStock account {purpose}", "text": link})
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
            request = Request("https://api.brevo.com/v3/smtp/email", method="POST", redirect="manual",
                              headers=headers, body=json.dumps(message))
            response = await fetch(request)
        except Exception as error:
            message = str(error).lower()
            if "header" in message:
                reason = "header"
            elif "redirect" in message:
                reason = "redirect"
            elif any(word in message for word in ("dns", "tls", "network", "connection")):
                reason = "connection"
            else:
                reason = "transport"
            logger.warning("Brevo request failed: %s (%s)", type(error).__name__, reason)
            raise EmailUnavailable("The email provider is unavailable.") from None
        if not response.ok:
            reason = "provider-rejection"
            if response.status in (401, 403):
                reason = "key-or-permission"
                try:
                    problem = await response.json()
                    description = str(problem.get("message", "")).lower()
                    if any(term in description for term in ("unrecognised ip", "unrecognized ip", "unauthorized ip", "ip address")):
                        reason = "ip-authorization"
                except (ValueError, TypeError, AttributeError):
                    pass
            logger.warning("Brevo rejected account email: HTTP %d (%s)", response.status, reason)
            raise EmailUnavailable("The email provider declined the message.")


email_service: EmailService = LinkEmailService()

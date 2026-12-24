import hashlib
import json
from ipaddress import ip_address

from fastapi import HTTPException, Request
from starlette.responses import JSONResponse
from workers import Request as WorkerRequest

from worker_config import getenv, request_env


def setting(name: str, default: int) -> int:
    return max(1, int(getenv(name, str(default))))


def client_ip(request: Request) -> str:
    # This header is provided by Cloudflare ingress. Do not trust X-Forwarded-For.
    ip = request.headers.get("cf-connecting-ip")
    try:
        if ip:
            return str(ip_address(ip))
    except ValueError:
        pass
    return request.client.host if request.client else "unknown"


async def enforce(request: Request, kind: str, default: int, seconds: int, *subjects: str,
                  include_ip: bool = True, ip_budget: tuple[int, int] | None = None):
    prefix = kind.upper()
    limit = setting(prefix + "_RATE_LIMIT", default)
    window = setting(prefix + "_RATE_WINDOW", seconds)
    policies = {f"subject:{subject}": (limit, window) for subject in subjects}
    if include_ip:
        ip_limit, ip_window = ip_budget or (default, seconds)
        if ip_budget:
            ip_limit = setting(prefix + "_IP_RATE_LIMIT", ip_limit)
            ip_window = setting(prefix + "_IP_RATE_WINDOW", ip_window)
        else:
            ip_limit, ip_window = limit, window
        policies["ip:" + client_ip(request)] = (ip_limit, ip_window)
    buckets = [
        {"key": hashlib.sha256(f"v2:{key}".encode()).hexdigest(), "limit": cap, "window": duration}
        for key, (cap, duration) in policies.items()
    ]
    try:
        binding = request_env.get().RATE_LIMITER
        stub = binding.getByName(kind)
        call = WorkerRequest("https://rate-limit.internal/hit", method="POST", body=json.dumps({"buckets": buckets}))
        result = await stub.fetch(call.js_object)
        if not result.ok:
            raise RuntimeError("Counter returned an error")
        data = await result.json()
        wait = int(data["retry_after"])
    except Exception:
        raise HTTPException(503, "Rate limiting is temporarily unavailable.") from None
    if wait:
        raise HTTPException(429, "Too many attempts. Try again shortly.", headers={"Retry-After": str(wait)})


async def enforce_email(request: Request, purpose: str, subject: str):
    await enforce(request, "email", 3, 300, f"{purpose}:{subject}", ip_budget=(30, 60))


class OrderBodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "POST" or scope["path"].rstrip("/") not in ("/orders", "/orders/quote"):
            await self.app(scope, receive, send)
            return
        limit = setting("ORDER_MAX_BODY_BYTES", 32768)
        request = Request(scope)
        length = request.headers.get("content-length")
        if length is not None and (not length.isdecimal() or len(length) > 10 or int(length) > limit):
            await JSONResponse({"detail": "Order request is too large."}, 413)(scope, receive, send)
            return
        content = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(content) + len(chunk) > limit:
                await JSONResponse({"detail": "Order request is too large."}, 413)(scope, receive, send)
                return
            content.extend(chunk)
            if not message.get("more_body"):
                break
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(content), "more_body": False}

        await self.app(scope, replay, send)

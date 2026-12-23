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


async def enforce(request: Request, kind: str, default: int, seconds: int, *subjects: str, include_ip: bool = True):
    raw_keys = (["ip:" + client_ip(request)] if include_ip else []) + ["subject:" + s for s in subjects]
    keys = sorted({hashlib.sha256(key.encode()).hexdigest() for key in raw_keys})
    options = {"keys": keys, "limit": setting(kind.upper() + "_RATE_LIMIT", default),
               "window": setting(kind.upper() + "_RATE_WINDOW", seconds)}
    try:
        binding = request_env.get().RATE_LIMITER
        stub = binding.getByName(kind)
        call = WorkerRequest("https://rate-limit.internal/hit", method="POST", body=json.dumps(options))
        result = await stub.fetch(call.js_object)
        if not result.ok:
            raise RuntimeError("Counter returned an error")
        data = await result.json()
        wait = int(data["retry_after"])
    except Exception:
        raise HTTPException(503, "Rate limiting is temporarily unavailable.") from None
    if wait:
        raise HTTPException(429, "Too many attempts. Try again shortly.", headers={"Retry-After": str(wait)})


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

import math
import os
import threading
import time
from collections import deque
from ipaddress import ip_address, ip_network
from typing import Protocol

from fastapi import HTTPException, Request
from starlette.responses import JSONResponse


def setting(name: str, default: int) -> int:
    return max(1, int(os.getenv(name, str(default))))


class RateLimiter(Protocol):
    def hit(self, keys: tuple[str, ...], limit: int, window: int) -> None: ...


def limited(seconds: int) -> HTTPException:
    return HTTPException(429, "Too many attempts. Try again shortly.", headers={"Retry-After": str(max(1, seconds))})


class MemoryRateLimiter:
    def __init__(self):
        self.buckets: dict[str, tuple[deque, int]] = {}
        self.lock = threading.Lock()
        self.sweep_after = 0.0

    def hit(self, keys: tuple[str, ...], limit: int, window: int) -> None:
        with self.lock:
            now = time.monotonic()
            if now >= self.sweep_after:
                self.buckets = {k: v for k, v in self.buckets.items() if v[0] and v[0][-1] + v[1] > now}
                self.sweep_after = now + 30
            if len(self.buckets) + sum(k not in self.buckets for k in keys) > 50_000:
                raise limited(30)
            queues = [self.buckets.setdefault(key, (deque(), window))[0] for key in keys]
            wait = 0
            for queue in queues:
                while queue and queue[0] + window <= now:
                    queue.popleft()
                if len(queue) >= limit:
                    wait = max(wait, math.ceil(queue[0] + window - now))
            if wait:
                raise limited(wait)
            for queue in queues:
                queue.append(now)


limiter: RateLimiter = MemoryRateLimiter()


def client_ip(request: Request) -> str:
    peer = request.client.host if request.client else "unknown"
    header = os.getenv("CLIENT_IP_HEADER", "").lower()
    networks = tuple(ip_network(x.strip()) for x in os.getenv("TRUSTED_PROXY_CIDRS", "").split(",") if x.strip())
    def trusted(address):
        return any(address in network for network in networks)

    try:
        if not header or not trusted(ip_address(peer)):
            return peer
        raw = request.headers.get(header, "")
        chain = [ip_address(part.strip()) for part in raw.split(",")] if raw else []
        if header == "cf-connecting-ip":
            return str(chain[0]) if len(chain) == 1 else peer
        if header == "x-forwarded-for":
            return next((str(address) for address in reversed(chain) if not trusted(address)), peer)
    except ValueError:
        pass
    return peer


def enforce(request: Request, kind: str, default: int, seconds: int, *subjects: str, include_ip: bool = True):
    keys = ([f"{kind}:ip:{client_ip(request)}"] if include_ip else []) + [f"{kind}:subject:{s}" for s in subjects]
    limiter.hit(tuple(keys), setting(f"{kind.upper()}_RATE_LIMIT", default),
                setting(f"{kind.upper()}_RATE_WINDOW", seconds))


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

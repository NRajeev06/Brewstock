from contextvars import ContextVar
from urllib.parse import urlsplit

from starlette.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse

request_env = ContextVar("request_env")


def getenv(name, default=None):
    env = request_env.get(None)
    return getattr(env, name, default) if env is not None else default


def valid_origin(raw):
    origin = raw.strip().rstrip("/")
    parsed = urlsplit(origin)
    if (parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username is not None
            or parsed.path or parsed.query or parsed.fragment or "*" in origin or any(c.isspace() for c in origin)):
        raise ValueError("Invalid HTTP origin")
    parsed.port
    return origin


class WorkerConfigMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        env = scope.get("env")
        token = request_env.set(env)
        try:
            try:
                origins = [valid_origin(s) for s in getenv("CORS_ORIGINS", "").split(",") if s.strip()]
                if not origins and scope["path"] != "/health":
                    raise ValueError("CORS_ORIGINS must be configured")
            except ValueError:
                await JSONResponse({"detail": "Invalid Worker origin configuration."}, 503)(scope, receive, send)
                return
            cors = CORSMiddleware(self.configured, allow_origins=origins,
                                  allow_methods=["*"], allow_headers=["*"], expose_headers=["Retry-After"])
            await cors(scope, receive, send)
        finally:
            request_env.reset(token)

    async def configured(self, scope, receive, send):
        if scope["path"] != "/health":
            try:
                valid_origin(getenv("FRONTEND_URL", ""))
                if len(getenv("JWT_SECRET", "").encode()) < 32 or getattr(request_env.get(), "RATE_LIMITER", None) is None:
                    raise ValueError("Required binding missing")
            except ValueError:
                await JSONResponse({"detail": "Incomplete Worker environment configuration."}, 503)(scope, receive, send)
                return
        await self.app(scope, receive, send)

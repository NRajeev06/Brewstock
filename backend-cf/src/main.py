from workers import asgi

from application import app
from rate_store import RateLimitStore as RateLimitStore

Default = asgi.entrypoint(app)

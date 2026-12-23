import asyncio
from contextvars import ContextVar
from functools import lru_cache

import pg8000.dbapi
from fastapi import HTTPException, Request
from sqlalchemy import URL, create_engine
from sqlalchemy.orm import declarative_base, Session
from sqlalchemy.pool import NullPool


Base = declarative_base()
_database_lock = asyncio.Lock()
_request_url: ContextVar[URL] = ContextVar("hyperdrive_url")


def _connect():
    # Resolve credentials only in the request that owns this connection.
    fields = _request_url.get().translate_connect_args(username="user")
    return pg8000.dbapi.connect(**fields, ssl_context=False)


@lru_cache(maxsize=1)
def _engine_template():
    # Reuse SQL compilation and PostgreSQL capability checks within this
    # isolate. The template holds no binding, credential or open connection.
    return create_engine("postgresql+pg8000://", creator=_connect, poolclass=NullPool, hide_parameters=True)


async def get_db(request: Request):
    binding = getattr(request.scope["env"], "HYPERDRIVE", None)
    if binding is None:
        raise HTTPException(status_code=503, detail="Missing required Worker binding: HYPERDRIVE")
    try:
        fields = {key: getattr(binding, key) for key in ("host", "port", "user", "password", "database")}
        if any(not fields[key] for key in ("host", "port", "user", "database")):
            raise ValueError
        url = URL.create(
            "postgresql+pg8000", host=str(fields["host"]), port=int(fields["port"]),
            username=str(fields["user"]), password=str(fields["password"] or ""),
            database=str(fields["database"]),
        )
    except (AttributeError, TypeError, ValueError) as exc:
        raise HTTPException(status_code=503, detail="Invalid HYPERDRIVE database binding") from exc

    # Workers can cancel a request whose only pending event is another
    # request releasing an asyncio lock. Use a timer owned by this request
    # while busy. Acquiring the free lock below does not yield.
    delay = 0.005
    while _database_lock.locked():
        await asyncio.sleep(delay)
        delay = min(delay * 2, 0.05)

    async with _database_lock:
        token = _request_url.set(url)
        try:
            engine = _engine_template().execution_options()
            with Session(engine, autoflush=False) as session:
                yield session
        finally:
            _request_url.reset(token)

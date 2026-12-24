"""Check limiter policies and the SQLite counter without production traffic."""
import asyncio
import json
from pathlib import Path
import sqlite3
import sys
from types import ModuleType, SimpleNamespace

from fastapi import HTTPException, Request

workers = ModuleType("workers")


class WorkerRequest:
    def __init__(self, url, *, body, method):
        assert method == "POST" and url == "https://rate-limit.internal/hit"
        self.body = body
        self.js_object = self

    async def json(self):
        return json.loads(self.body)


class WorkerResponse:
    def __init__(self, data):
        self.data = data
        self.ok = True

    async def json(self):
        return self.data


class SqliteStorage:
    def __init__(self):
        self.connection = sqlite3.connect(":memory:")
        self.sql = self

    def exec(self, statement, *arguments):
        cursor = self.connection.execute(statement, arguments)
        if cursor.description:
            total, first = cursor.fetchone()
            return SimpleNamespace(one=lambda: SimpleNamespace(total=total, first=first))
        return cursor

    def transactionSync(self, action):
        with self.connection:
            return action()


class RateLimiterBinding:
    def __init__(self, storage):
        self.storage = storage
        self.stores = {}

    def getByName(self, name):
        if name not in self.stores:
            self.stores[name] = rate_store.RateLimitStore(SimpleNamespace(storage=self.storage()), None)
        return self.stores[name]

    def close(self):
        for store in self.stores.values():
            store.sql.connection.close()


class DurableObject:
    def __init__(self, ctx, _env):
        self.ctx = ctx


workers.Request = WorkerRequest
workers.Response = SimpleNamespace(json=WorkerResponse)
workers.DurableObject = DurableObject
sys.modules["workers"] = workers
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

import rate_store
from rate_limits import enforce, enforce_email
from worker_config import request_env


def client(ip):
    return Request({"type": "http", "headers": [(b"cf-connecting-ip", ip.encode())]})


async def limited(action, expected):
    try:
        await action()
    except HTTPException as error:
        assert error.status_code == 429, error.status_code
        assert int(error.headers["Retry-After"]) == expected, error.headers
    else:
        raise AssertionError("Expected the request to be throttled")


async def main():
    seconds = 1000
    rate_store.time = SimpleNamespace(time=lambda: seconds)
    binding = RateLimiterBinding(SqliteStorage)
    token = request_env.set(SimpleNamespace(RATE_LIMITER=binding))
    first = client("198.51.100.1")
    second = client("198.51.100.2")
    try:
        for _ in range(3):
            await enforce_email(first, "registration", "first-recipient")
        await limited(lambda: enforce_email(first, "registration", "first-recipient"), 300)
        await limited(lambda: enforce_email(second, "registration", "first-recipient"), 300)
        await enforce_email(first, "reset", "first-recipient")
        for number in range(26):
            await enforce_email(first, "registration", f"recipient-{number}")
        await limited(lambda: enforce_email(first, "registration", "another-recipient"), 60)
        await enforce_email(second, "registration", "another-recipient")
        seconds += 60
        await enforce_email(first, "registration", "yet-another-recipient")
        await limited(lambda: enforce_email(first, "registration", "first-recipient"), 240)

        for _ in range(5):
            await enforce(first, "login", 5, 60, "account-a", ip_budget=(50, 60))
        await limited(lambda: enforce(first, "login", 5, 60, "account-a", ip_budget=(50, 60)), 60)
        for _ in range(5):
            await enforce(first, "login", 5, 60, "account-b", ip_budget=(50, 60))
        for _ in range(121):
            await enforce(first, "authenticated", 300, 60, "account-a", include_ip=False)
        await enforce(first, "authenticated", 300, 60, "account-b", include_ip=False)

        seconds += 240
        await enforce_email(first, "registration", "first-recipient")
    finally:
        request_env.reset(token)
        binding.close()

    print("Rate-limit checks passed: shared IPs, per-recipient cooldowns, independent recovery, login isolation and expiry.")


if __name__ == "__main__":
    asyncio.run(main())

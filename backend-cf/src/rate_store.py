import math
import time

from workers import DurableObject, Response


class RateLimitStore(DurableObject):
    """SQLite-backed sliding windows. Each rate-limit category owns one object."""

    def __init__(self, ctx, env):
        super().__init__(ctx, env)
        self.sql = ctx.storage.sql
        self.sql.exec("CREATE TABLE IF NOT EXISTS hits (bucket TEXT NOT NULL, expires INTEGER NOT NULL)")
        self.sql.exec("CREATE INDEX IF NOT EXISTS hits_bucket_expiry ON hits (bucket, expires)")
        self.sql.exec("CREATE INDEX IF NOT EXISTS hits_expiry ON hits (expires)")

    async def fetch(self, request):
        body = await request.json()
        now = int(time.time() * 1000)
        buckets = body.get("buckets")
        if buckets is None:
            # Accept requests still in flight from the previous Worker version.
            buckets = [{"key": key, "limit": body["limit"], "window": body["window"]}
                       for key in body["keys"]]

        # There is no suspension point inside the SQLite transaction.
        def record():
            self.sql.exec("DELETE FROM hits WHERE expires <= ?", now)
            wait = 0
            for bucket in buckets:
                state = self.sql.exec(
                    "SELECT count(*) AS total, min(expires) AS first FROM hits WHERE bucket = ?", bucket["key"],
                ).one()
                if state.total >= bucket["limit"]:
                    wait = max(wait, math.ceil((state.first - now) / 1000))
            if wait:
                return wait
            for bucket in buckets:
                self.sql.exec("INSERT INTO hits VALUES (?, ?)", bucket["key"], now + bucket["window"] * 1000)
            return 0

        wait = self.ctx.storage.transactionSync(record)
        return Response.json({"retry_after": wait})

import os

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from starlette.responses import JSONResponse

from rate_limits import OrderBodyLimit
from routes import auth, charges, customers, items, menu, orders, reports, revenue, stock, suppliers, tables, team
from security import require_account

app = FastAPI(title="BrewStock API", description="Café POS and inventory management backend", version="3.0.0")

# Redact input values from validation errors, especially passwords and tokens.
@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    errors = [{"loc": row["loc"], "msg": row["msg"], "type": row["type"]} for row in exc.errors()]
    status = 400 if request.url.path.endswith(("/payment", "/payment/quote")) else 422
    return JSONResponse({"detail": errors}, status_code=status)


app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(OrderBodyLimit)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[s.strip().rstrip("/") for s in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
                   if s.strip() and "*" not in s],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Retry-After"],
)

for router in (auth, charges, customers, items, menu, orders, reports, revenue, stock, suppliers, tables, team):
    app.include_router(router.router)


@app.get("/")
def root(_: dict = Depends(require_account)):
    return {"status": "ok", "app": "BrewStock", "version": "3.0.0"}


@app.get("/health")
def health():
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn

    # Client IP resolution uses the actual peer and an explicit trusted proxy list.
    uvicorn.run("main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), proxy_headers=False)

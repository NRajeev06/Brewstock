import sys

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.formparsers import MultiPartParser
from starlette.responses import JSONResponse

from rate_limits import OrderBodyLimit
from routes import auth, charges, customers, google_accounts, items, menu, orders, reports, revenue, stock, suppliers, tables, team
from security import require_account
from worker_config import WorkerConfigMiddleware

# Workers cannot spill multipart uploads to disk.
MultiPartParser.spool_max_size = sys.maxsize
api = FastAPI(title="BrewStock API", version="3.0.0")
api.add_middleware(OrderBodyLimit)


@api.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    errors = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    status = 400 if request.url.path.endswith(("/payment", "/payment/quote")) else 422
    return JSONResponse({"detail": errors}, status_code=status)


for module in (auth, google_accounts, charges, customers, items, menu, orders, reports, revenue, stock, suppliers, tables, team):
    api.include_router(module.router)


@api.get("/")
async def root(_: dict = Depends(require_account)):
    return {"status": "ok", "app": "BrewStock", "version": "3.0.0"}


@api.get("/health")
async def health():
    return {"status": "healthy"}


app = WorkerConfigMiddleware(api)

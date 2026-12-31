from urllib.parse import urlsplit

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError

from .config import settings
from .dependencies import Db
from .repositories import DEMO_SLUG
from .routers import authentication, business, demo, media, platform, shop, storefront

app = FastAPI(title="OneVisit Grocery API", version="1.0.0")
class ConfiguredCORSMiddleware(CORSMiddleware):
    def is_allowed_origin(self, origin):
        return settings.allows_origin(origin)


app.add_middleware(ConfiguredCORSMiddleware,
                   allow_credentials=True, allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                   allow_headers=["Content-Type", "Authorization"])


@app.middleware("http")
async def protect_browser_requests(request: Request, call_next):
    origin = request.headers.get("origin")
    if request.url.path.startswith("/api/") and not request.url.path.startswith("/api/demo/"):
        demo_host = f"{DEMO_SLUG}.{settings.app_base_domain}"
        try:
            site_host = urlsplit(origin or "").hostname
            referer = urlsplit(request.headers.get("referer", ""))
            source_host = referer.hostname
        except ValueError:
            return JSONResponse({"detail": "Invalid request origin."}, status_code=400)
        if (demo_host in {site_host, source_host, request.url.hostname}
                or (source_host in {"localhost", "127.0.0.1", "::1"}
                    and (referer.path + "/").startswith(f"/store/{DEMO_SLUG}/"))):
            return JSONResponse({"detail": "The demo only serves its read-only sample data."}, status_code=403)
    if request.method in {"POST", "PUT", "PATCH", "DELETE"} and origin and not settings.allows_origin(origin):
        return JSONResponse({"detail": "Request origin is not allowed."}, status_code=403)
    if request.method in {"POST", "PUT", "PATCH"} and request.url.path.startswith("/api/"):
        length = request.headers.get("content-length")
        if length and length.isdecimal() and int(length) > settings.app_max_upload_bytes + 256 * 1024:
            return JSONResponse({"detail": "Request body is too large."}, status_code=413)
    response = await call_next(request)
    if request.url.path.startswith("/api/") and not request.url.path.startswith("/api/media/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(RequestValidationError)
def invalid_request(_request, exc):
    fields = [{"loc": list(error["loc"]), "msg": error["msg"]} for error in exc.errors()]
    return JSONResponse({"detail": fields}, status_code=422)


@app.exception_handler(IntegrityError)
def conflict(_request, _exc):
    return JSONResponse({"detail": "The record conflicts with existing data. Refresh and try again."}, status_code=409)


@app.exception_handler(OperationalError)
def database_unavailable(_request, exc):
    code = exc.orig.args[0] if exc.orig and exc.orig.args else None
    if code in (1205, 1213):
        return JSONResponse({"detail": "The store is busy. Please try again."}, status_code=503, headers={"Retry-After": "1"})
    return JSONResponse({"detail": "The database is unavailable. Please try again later."}, status_code=503)


api = APIRouter(prefix="/api")


@api.get("/health")
def health():
    return {"status": "ok"}


@api.get("/ready")
def ready(db: Db):
    db.execute(text("SELECT 1"))
    db.execute(text("SELECT version_num FROM alembic_version"))
    return {"status": "ready"}


for router in (authentication.router, business.router, demo.router, platform.router, shop.router, storefront.router, media.router):
    api.include_router(router)
app.include_router(api)

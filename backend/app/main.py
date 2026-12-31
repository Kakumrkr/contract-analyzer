import asyncio
import hashlib
import logging
import secrets
import time
from collections import deque
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app import config, store
from app.routers import analysis, chat, documents, upload
from evaluations.run import evaluate

log = logging.getLogger(__name__)


async def sweep():
    while True:
        await asyncio.sleep(300)
        try:
            await asyncio.to_thread(store.purge)
        except Exception:
            log.error("Document cleanup failed")


@asynccontextmanager
async def lifespan(app):
    await asyncio.to_thread(store.purge)
    task = asyncio.create_task(sweep())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


app = FastAPI(title="ContractAI", version="2.0.0", lifespan=lifespan)
hits: dict[str, deque[float]] = {}


def limited(ip: str):
    now = time.monotonic()
    for key in list(hits):
        if hits[key][-1] <= now - 60:
            del hits[key]
    bucket = hits.setdefault(ip, deque())
    while bucket and bucket[0] <= now - 60:
        bucket.popleft()
    if len(bucket) >= config.RATE_LIMIT:
        return True
    bucket.append(now)
    return False


@app.middleware("http")
async def session(request: Request, call_next):
    origin = request.headers.get("origin")
    if request.method in ("POST", "DELETE"):
        if (
            origin
            and origin != config.FRONTEND_ORIGIN
            and origin != str(request.base_url).rstrip("/")
        ):
            return JSONResponse({"detail": "Unexpected origin."}, 403)
        if limited(request.client.host if request.client else "unknown"):
            return JSONResponse(
                {"detail": "Too many requests. Retry in a minute."}, 429
            )
    sid = request.cookies.get("workspace") or secrets.token_urlsafe(32)
    token = store.owner.set(hashlib.sha256(sid.encode()).hexdigest())
    rid = uuid4().hex
    try:
        response = await call_next(request)
    except Exception as exc:
        log.error("request_id=%s failure=%s", rid, type(exc).__name__)
        response = JSONResponse({"detail": "Something went wrong on the server."}, 500)
    finally:
        store.owner.reset(token)
    response.headers["X-Request-ID"] = rid
    response.headers["Cache-Control"] = "no-store"
    if not request.cookies.get("workspace"):
        response.set_cookie(
            "workspace",
            sid,
            httponly=True,
            samesite="strict",
            secure=config.SECURE_COOKIE,
        )
    return response


app.add_middleware(
    CORSMiddleware,
    allow_origins=[config.FRONTEND_ORIGIN],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, exc: RequestValidationError):
    first = exc.errors()[0]
    field = ".".join(str(p) for p in first["loc"] if p != "body")
    return JSONResponse({"detail": f"Invalid request: {field} {first['msg']}"}, 422)


app.include_router(upload.router, prefix="/upload")
app.include_router(analysis.router, prefix="/analysis")
app.include_router(chat.router, prefix="/chat")
app.include_router(documents.router, prefix="/documents")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready():
    store.listing()
    return {
        "status": "ready",
        "ai": bool(config.OPENAI_API_KEY),
        "ttl": config.TTL_SECONDS,
        "max_mb": config.MAX_FILE_SIZE_MB,
    }


@app.get("/evaluation")
def evaluation():
    return evaluate()

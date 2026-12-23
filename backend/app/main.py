import os
import time
from collections import defaultdict, deque

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from starlette.responses import JSONResponse

from app import admin_ops, alumnos, auditorias, auth, catalogos, consentimientos, consulta, documentos, historial, notificaciones, solicitudes  # noqa: F401
from app.alumnos import purge_models  # noqa: F401
from app.auditorias.router import router as auditorias_router
from app.alumnos.router import router as alumnos_router, solicitudes_router as alumnos_solicitudes_router
from app.alumnos.purge_router import router as alumno_purge_router
from app.auth.router import router as auth_router
from app.auth.users_router import router as users_router
from app.admin_ops.router import router as admin_operations_router
from app.catalogos.router import router as catalogos_router
from app.catalogos.admin_router import router as catalogos_admin_router
from app.catalogos.seed import ensure_requisitos_documentales, ensure_superadmin, seed_catalogos, seed_usuarios
from app.consulta.router import router as consulta_router
from app.documentos.router import router as documentos_router
from app.infra.config import get_settings
from app.infra.db import SessionLocal
from app.notificaciones.admin_router import router as plantillas_router
from app.notificaciones.router import router as consentimientos_router
from app.reportes.router import router as reportes_router, admin_router
from app.solicitudes.router import router as solicitudes_router

settings = get_settings()
app = FastAPI(
    title="FACE Preinscripción API",
    docs_url="/docs" if settings.expose_docs else None,
    redoc_url="/redoc" if settings.expose_docs else None,
    openapi_url="/openapi.json" if settings.expose_docs else None,
    # La telemetría nativa de FastAPI se activa sola si detecta un provider de
    # OpenTelemetry; en 0.165.1 con opentelemetry-api 1.46 rompía todas las
    # requests (get_logger() con firma nueva). No usamos OTel: apagado explícito.
    telemetry={"tracing": False, "metrics": False, "logs": False},
)
origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:4200").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

_RATE_LIMITS = {
    "/auth/request-otp": (5, 60),
    "/auth/verify-otp": (10, 60),
    "/auth/google": (10, 60),
    "/consulta": (10, 60),
}
_rate_hits: dict[str, deque[float]] = defaultdict(deque)


@app.middleware("http")
async def security_and_rate_limit(request: Request, call_next):
    now = time.time()
    path = request.url.path
    limit = _RATE_LIMITS.get(path)
    if limit:
        max_hits, window = limit
        ip = request.client.host if request.client else "unknown"
        key = f"{ip}:{path}"
        hits = _rate_hits[key]
        while hits and now - hits[0] > window:
            hits.popleft()
        if len(hits) >= max_hits:
            return JSONResponse({"detail": "demasiadas solicitudes, intente más tarde"}, status_code=429)
        hits.append(now)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.scheme == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(alumnos_router)
app.include_router(alumno_purge_router)
app.include_router(alumnos_solicitudes_router)
app.include_router(catalogos_router)
app.include_router(catalogos_admin_router)
app.include_router(documentos_router)
app.include_router(solicitudes_router)
app.include_router(consulta_router)
app.include_router(auditorias_router)
app.include_router(consentimientos_router)
app.include_router(plantillas_router)
app.include_router(reportes_router)
app.include_router(admin_router)
app.include_router(admin_operations_router)


@app.on_event("startup")
def startup_seed():
    with SessionLocal() as db:
        ensure_superadmin(db, settings.superadmin_email)
        if settings.seed_demo:
            seed_usuarios(db)
            seed_catalogos(db)
        else:
            ensure_requisitos_documentales(db)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def _check_db() -> bool:
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def _check_redis() -> bool:
    try:
        import redis

        client = redis.Redis.from_url(settings.redis_url, socket_connect_timeout=2,
                                      socket_timeout=2)
        return bool(client.ping())
    except Exception:
        return False


def _check_minio() -> bool:
    try:
        from minio import Minio

        client = Minio(settings.minio_endpoint, access_key=settings.minio_access_key,
                       secret_key=settings.minio_secret_key, secure=False)
        return bool(client.bucket_exists(settings.minio_bucket))
    except Exception:
        return False


@app.get("/health/ready")
def ready():
    checks = {"database": _check_db(), "redis": _check_redis(), "minio": _check_minio()}
    ok = all(checks.values())
    return JSONResponse({"status": "ok" if ok else "degraded", "checks": checks},
                        status_code=200 if ok else 503)

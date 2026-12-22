import os
import secrets
from pathlib import Path
from typing import List

from sqlalchemy.engine import make_url


def _as_bool(value: str, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _as_list(value: str, default: List[str]) -> List[str]:
    if value is None:
        return default
    return [item.strip() for item in value.split(",") if item.strip()]


def _default_fallback_sqlite_url() -> str:
    if os.getenv("VERCEL"):
        return "sqlite:////tmp/dev_fallback.db"
    backend_dir = Path(__file__).resolve().parents[1]
    fallback_db_path = backend_dir / "instance" / "dev_fallback.db"
    return f"sqlite:///{fallback_db_path}"


def _resolve_secret_key() -> str:
    """Resolve SECRET_KEY: require it in production, auto-generate for dev/serverless."""
    key = os.getenv("SECRET_KEY")
    if key:
        return key
    if _as_bool(os.getenv("FLASK_DEBUG"), default=False) or os.getenv("VERCEL"):
        return f"dev-auto-{secrets.token_hex(16)}"
    raise RuntimeError(
        "SECRET_KEY environment variable is required in production. "
        "Set it in your .env file or system environment."
    )


def _normalize_database_url(url: str) -> str:
    """Normalize database URL schemes and paths to ensure cross-platform compatibility."""
    if not url:
        return url
    trimmed = url.strip()
    if trimmed.startswith("postgres://"):
        return f"postgresql+psycopg://{trimmed[len('postgres://'):]}"
    if trimmed.startswith("postgresql://") and not trimmed.startswith("postgresql+"):
        return f"postgresql+psycopg://{trimmed[len('postgresql://'):]}"
    if trimmed.startswith("sqlite:///"):
        sqlite_path = trimmed[len("sqlite:///"):]
        if not sqlite_path.startswith("/") and sqlite_path != ":memory:":
            backend_dir = Path(__file__).resolve().parents[1]
            if sqlite_path.startswith("instance/"):
                full_path = (backend_dir / sqlite_path).resolve()
            elif sqlite_path.startswith("backend/instance/"):
                full_path = (backend_dir.parent / sqlite_path).resolve()
            else:
                full_path = (backend_dir / "instance" / sqlite_path).resolve()
            return f"sqlite:///{full_path}"
    return trimmed


def _resolve_database_url() -> str:
    """Resolve DATABASE_URL: require it or fallback in debug/serverless mode."""
    url = os.getenv("DATABASE_URL")
    if url:
        return _normalize_database_url(url)
    if _as_bool(os.getenv("FLASK_DEBUG"), default=False) or os.getenv("VERCEL"):
        return _default_fallback_sqlite_url()
    raise RuntimeError(
        "DATABASE_URL environment variable is required in production. "
        "Set it in your .env file or system environment."
    )


def _uses_transaction_pooler(url: str) -> bool:
    """Supabase's transaction pooler (port 6543) cannot use prepared statements."""
    if _as_bool(os.getenv("DB_DISABLE_PREPARED_STATEMENTS"), default=False):
        return True
    try:
        return make_url(url).port == 6543
    except Exception:
        return False


def _engine_options(url: str) -> dict:
    if url.startswith("sqlite"):
        return {}
    options = {
        "pool_size": int(os.getenv("DB_POOL_SIZE", "5")),
        "pool_timeout": int(os.getenv("DB_POOL_TIMEOUT", "30")),
        "pool_recycle": int(os.getenv("DB_POOL_RECYCLE", "1800")),
        "max_overflow": int(os.getenv("DB_MAX_OVERFLOW", "10")),
        "pool_pre_ping": True,
    }
    if url.startswith("postgresql"):
        # Bound new connections in the request pool as well as the startup probe.
        connect_args = {}
        if "connect_timeout" not in make_url(url).query:
            connect_args["connect_timeout"] = int(os.getenv("DB_CONNECT_TIMEOUT", "10"))
        if _uses_transaction_pooler(url):
            connect_args["prepare_threshold"] = None
        if connect_args:
            options["connect_args"] = connect_args
    return options


class Config:
    DEBUG = _as_bool(os.getenv("FLASK_DEBUG"), default=False)
    DEMO_MODE = _as_bool(os.getenv("DEMO_MODE"), default=False)
    # In demo mode the seeded sign-ins are public, so admins can't edit,
    # deactivate or re-role those accounts. Set to 0 to allow it.
    DEMO_LOCK_SEEDED_ACCOUNTS = _as_bool(os.getenv("DEMO_LOCK_SEEDED_ACCOUNTS"), default=DEMO_MODE)

    SECRET_KEY = _resolve_secret_key()
    JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
    JWT_ACCESS_EXPIRES_SECONDS = int(os.getenv("JWT_ACCESS_EXPIRES_SECONDS", os.getenv("JWT_EXPIRES_SECONDS", "3600")))
    JWT_REFRESH_EXPIRES_SECONDS = int(os.getenv("JWT_REFRESH_EXPIRES_SECONDS", "604800"))

    SQLALCHEMY_DATABASE_URI = _resolve_database_url()
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ECHO = _as_bool(os.getenv("SQLALCHEMY_ECHO"), default=False)
    SQLALCHEMY_ENGINE_OPTIONS = _engine_options(SQLALCHEMY_DATABASE_URI)

    CORS_ORIGINS = _as_list(
        os.getenv("CORS_ORIGINS"),
        default=["http://127.0.0.1:5173", "http://localhost:5173"],
    )

    TURNSTILE_SECRET_KEY = os.getenv("TURNSTILE_SECRET_KEY", "").strip()
    TURNSTILE_HOSTNAMES = [
        host.strip().lower()
        for host in os.getenv("TURNSTILE_HOSTNAMES", "diabetes-expert-system-chi.vercel.app").split(",")
        if host.strip()
    ]
    GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "").strip() or None


    # Rate limiting
    RATELIMIT_DEFAULT = os.getenv("RATELIMIT_DEFAULT", "200 per minute")
    # Rate-limit counters must be shared by every gunicorn worker, or each
    # worker counts separately (4 workers = 4x the limit). Railway's Redis
    # add-on sets REDIS_URL; without it we fall back to per-process memory.
    RATELIMIT_STORAGE_URI = os.getenv("RATELIMIT_STORAGE_URI") or os.getenv("REDIS_URL") or "memory://"
    # If Redis is briefly unreachable, keep serving with in-memory limits
    # instead of failing every request.
    RATELIMIT_IN_MEMORY_FALLBACK_ENABLED = True
    RATELIMIT_SWALLOW_ERRORS = True
    # Reject oversized request bodies (avatars are capped at 2 MB separately).
    MAX_CONTENT_LENGTH = int(os.getenv("MAX_CONTENT_LENGTH", str(5 * 1024 * 1024)))
    # Number of trusted reverse proxies in front of the app. Railway adds one;
    # with 0 the X-Forwarded-For header is ignored (safe default locally).
    TRUSTED_PROXY_COUNT = int(os.getenv("TRUSTED_PROXY_COUNT", "1" if os.getenv("RAILWAY_ENVIRONMENT") else "0"))

    DB_AUTO_CREATE = _as_bool(os.getenv("DB_AUTO_CREATE"), default=False)
    SEED_DEMO_DATA = _as_bool(os.getenv("SEED_DEMO_DATA"), default=True)
    # V3 is the merged rule set; v1 and v2 remain available for compatibility.
    RULES_SEED_VERSION = (os.getenv("RULES_SEED_VERSION", "v3").strip().lower() or "v3")

    # Refuse to start unless DATABASE_URL is PostgreSQL (e.g. Supabase); never
    # fall back to a local SQLite file.
    REQUIRE_POSTGRES = _as_bool(os.getenv("REQUIRE_POSTGRES"), default=False)

    DB_FALLBACK_ENABLED = _as_bool(os.getenv("DB_FALLBACK_ENABLED"), default=False)
    DB_FALLBACK_URL = os.getenv("DB_FALLBACK_URL", _default_fallback_sqlite_url())
    DB_FALLBACK_AUTO_CREATE = _as_bool(os.getenv("DB_FALLBACK_AUTO_CREATE"), default=True)
    DB_FALLBACK_SEED = _as_bool(os.getenv("DB_FALLBACK_SEED"), default=True)

    REPORT_CLINIC_NAME = os.getenv("REPORT_CLINIC_NAME", "General Diabetes Clinic")
    REPORT_CLINIC_ADDRESS = os.getenv("REPORT_CLINIC_ADDRESS", "Clinical Services Unit")
    REPORT_CLINIC_PHONE = os.getenv("REPORT_CLINIC_PHONE", "")
    REPORT_CLINIC_EMAIL = os.getenv("REPORT_CLINIC_EMAIL", "")

    DB_FALLBACK_ACTIVE = False
    DB_PRIMARY_DATABASE_URI = None

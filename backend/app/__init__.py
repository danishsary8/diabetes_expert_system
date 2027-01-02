import logging
import os
import sys
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path
from time import monotonic

import click
from flask import Flask, g, make_response, request
from flask_cors import CORS
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError

from .config import Config
from .dependencies import init_dependencies
from .errors import register_error_handlers
from .extensions import db, limiter, migrate
from .routes.admin_routes import admin_bp
from .routes.assessment_routes import assessment_bp
from .routes.auth_routes import auth_bp
from .routes.fact_routes import fact_bp
from .routes.notification_routes import notification_bp
from .routes.patient_routes import patient_bp
from .routes.treatment_plan_routes import treatment_plan_bp
from .routes.rule_routes import rule_bp
from .routes.dashboard_routes import dashboard_bp
from .utils.api_response import success_response
from .utils.seed import seed_demo_data

MIGRATIONS_DIR = Path(__file__).resolve().parents[1] / "migrations"


def _configure_logging(app: Flask):
    """Configure structured logging for the application."""
    log_level = logging.DEBUG if app.config["DEBUG"] else logging.INFO
    formatter = logging.Formatter(
        fmt="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
    )

    stream_handler = logging.StreamHandler(sys.stdout)
    stream_handler.setFormatter(formatter)
    stream_handler.setLevel(log_level)

    app.logger.handlers.clear()
    app.logger.addHandler(stream_handler)
    app.logger.setLevel(log_level)

    @app.before_request
    def start_request_timer():
        g.request_started = monotonic()

    @app.after_request
    def log_slow_or_failed_requests(response):
        started = getattr(g, "request_started", None)
        if started is None:
            return response
        elapsed_ms = (monotonic() - started) * 1000
        if elapsed_ms >= 1000 or response.status_code >= 500:
            # The endpoint name excludes patient IDs, query strings and request bodies.
            app.logger.warning(
                "endpoint=%s method=%s status=%d duration_ms=%.0f",
                request.endpoint, request.method, response.status_code, elapsed_ms,
            )
        return response

    # Quiet noisy loggers
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
    logging.getLogger("werkzeug").setLevel(logging.INFO)


def _add_security_headers(app: Flask):
    """Add security response headers to every response."""

    @app.after_request
    def set_security_headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        if not app.config["DEBUG"]:
            response.headers["Strict-Transport-Security"] = (
                "max-age=31536000; includeSubDomains"
            )
        return response


def _register_cli_commands(app: Flask):
    """Register custom CLI commands for maintenance tasks."""

    @app.cli.command("sync-knowledge-base")
    @click.option("--version", type=click.Choice(["v1", "v2", "v3"]), default=None)
    def sync_knowledge_base_command(version):
        """Synchronize the selected rules and fact catalog, preserving accounts."""
        from .utils.seed import sync_knowledge_base

        if version:
            app.config["RULES_SEED_VERSION"] = version
        result = sync_knowledge_base()
        click.echo(
            f"Knowledge base synchronized ({app.config['RULES_SEED_VERSION']}): "
            f"{result['rules']} active rules, {result['facts']} facts."
        )

    @app.cli.command("cleanup-tokens")
    def cleanup_tokens():
        """Remove expired revoked tokens from the database."""
        from .models.entities import RevokedToken

        cutoff = datetime.now(UTC).replace(tzinfo=None) - timedelta(hours=1)
        deleted = RevokedToken.query.filter(
            RevokedToken.expires_at < cutoff
        ).delete()
        db.session.commit()
        app.logger.info("Cleaned up %d expired revoked tokens.", deleted)

    @app.cli.command("seed-db")
    def seed_db():
        """Seed the database with medical rules, roles, and demo users."""
        from .utils.seed import seed_demo_data
        app.logger.info("Starting database seeding...")
        try:
            seed_demo_data()
            app.logger.info("Database seeded successfully.")
        except Exception as e:
            app.logger.error("Error during seeding: %s", e)
            db.session.rollback()


# Arbitrary application-wide key for pg_advisory_xact_lock.
_STARTUP_LOCK_ID = 720391527


@contextmanager
def _startup_lock():
    """Run schema creation and seeding in one process at a time.

    Gunicorn starts several workers (and a host may start several instances)
    that all run create_app() at once. Without this, workers race on an empty
    database, fail with duplicate-key errors, and gunicorn halts the server.
    A transaction-level lock is used because session-level advisory locks are
    unsafe behind a transaction pooler such as Supabase port 6543.
    """
    if db.engine.dialect.name != "postgresql":
        yield
        return
    with db.engine.connect() as conn, conn.begin():
        conn.execute(text("SELECT pg_advisory_xact_lock(:id)"), {"id": _STARTUP_LOCK_ID})
        yield


def _stamp_new_schema_as_migrated():
    """Mark a schema built by db.create_all() as being at the latest migration.

    Without this, a later `flask db upgrade` replays the initial migration and
    fails with "relation ... already exists".
    """
    from alembic.runtime.migration import MigrationContext
    from alembic.script import ScriptDirectory

    try:
        script = ScriptDirectory(str(MIGRATIONS_DIR))
        with db.engine.begin() as conn:
            context = MigrationContext.configure(conn)
            if not context.get_current_heads():
                context.stamp(script, "head")
    except Exception as e:
        logging.getLogger(__name__).warning("Could not stamp migration version: %s", e)


def _ensure_user_profile_columns():
    """Ensure newly added columns to users table exist in existing database schemas."""
    try:
        inspector = inspect(db.engine)
        if "users" not in inspector.get_table_names():
            return
        existing_cols = {col["name"] for col in inspector.get_columns("users")}
        columns_to_add = [
            ("avatar_url", "TEXT"),
            ("phone", "VARCHAR(40)"),
            ("department", "VARCHAR(120)"),
            ("title", "VARCHAR(120)"),
            ("hospital_affiliation", "VARCHAR(255)"),
            ("license_number", "VARCHAR(80)"),
            ("bio", "TEXT"),
            ("google_sub", "VARCHAR(255)"),
        ]
        with db.engine.connect() as conn:
            for col_name, col_type in columns_to_add:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE users ADD COLUMN {col_name} {col_type}"))
            conn.commit()
    except Exception as e:
        logging.getLogger(__name__).warning("Could not auto-add user columns: %s", e)


def _ensure_fact_columns():
    """Ensure newly added columns to facts table exist in existing database schemas."""
    try:
        inspector = inspect(db.engine)
        if "facts" not in inspector.get_table_names():
            return
        existing_cols = {col["name"] for col in inspector.get_columns("facts")}
        if "question_km" not in existing_cols:
            with db.engine.connect() as conn:
                conn.execute(text("ALTER TABLE facts ADD COLUMN question_km TEXT"))
                conn.commit()
    except Exception as e:
        logging.getLogger(__name__).warning("Could not auto-add fact columns: %s", e)


def _ensure_patient_profile_columns():
    """Bring older SQLite patient tables up to date without replacing data."""
    try:
        inspector = inspect(db.engine)
        if "patients" not in inspector.get_table_names():
            return

        existing_cols = {col["name"] for col in inspector.get_columns("patients")}
        columns_to_add = [
            ("height_cm", "FLOAT"),
            ("weight_kg", "FLOAT"),
            ("waist_circumference", "FLOAT"),
            ("smoking", "BOOLEAN"),
            ("sedentary_lifestyle", "BOOLEAN"),
            ("family_history", "BOOLEAN"),
            ("hypertension", "BOOLEAN"),
            ("high_cholesterol", "BOOLEAN"),
            ("profile_completed_at", "DATETIME"),
        ]

        with db.engine.connect() as conn:
            for col_name, col_type in columns_to_add:
                if col_name not in existing_cols:
                    conn.execute(text(f"ALTER TABLE patients ADD COLUMN {col_name} {col_type}"))
            conn.commit()
    except Exception as e:
        logging.getLogger(__name__).warning("Could not auto-add patient profile columns: %s", e)


def create_app(config_object=Config):
    app = Flask(__name__)
    app.config.from_object(config_object)
    proxy_count = int(app.config.get("TRUSTED_PROXY_COUNT") or 0)
    if proxy_count > 0:
        # Behind Railway's proxy every request would otherwise share the
        # proxy's IP, so rate limits would count all visitors together.
        from werkzeug.middleware.proxy_fix import ProxyFix
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxy_count, x_proto=proxy_count)
    _resolve_startup_database(app)

    # Core setup
    _configure_logging(app)
    _log_active_database(app)
    cors_origins = list(app.config.get("CORS_ORIGINS", []))
    default_cors_patterns = [
        r"https://.*\.vercel\.app",
        r"http://localhost(:\d+)?",
        r"http://127\.0\.0\.1(:\d+)?",
    ]
    for pattern in default_cors_patterns:
        if pattern not in cors_origins:
            cors_origins.append(pattern)
    CORS(app, resources={r"/api/*": {"origins": cors_origins}})
    _add_security_headers(app)

    db.init_app(app)
    migrate.init_app(app, db, directory=str(MIGRATIONS_DIR))
    limiter.init_app(app)
    storage = str(app.config.get("RATELIMIT_STORAGE_URI") or "memory://")
    if storage.startswith("memory"):
        app.logger.info("Rate limits use per-process memory; set REDIS_URL to share them across workers.")
    else:
        app.logger.info("Rate limits use shared storage: %s", storage.split("://", 1)[0])

    # Ensure models are imported before migration autogeneration.
    from . import models  # noqa: F401

    with app.app_context(), _startup_lock():
        if app.config.get("DB_AUTO_CREATE", False):
            existing_tables = set(inspect(db.engine).get_table_names())
            db.create_all()
            if not existing_tables & set(db.metadata.tables):
                _stamp_new_schema_as_migrated()

        _ensure_user_profile_columns()
        _ensure_fact_columns()
        _ensure_patient_profile_columns()

        if app.config.get("SEED_DEMO_DATA", True):
            # Only run automatic seed if database has not been seeded yet
            from app.models.entities import User
            try:
                if not User.query.first():
                    table_names = set(inspect(db.engine).get_table_names())
                    required_seed_tables = {"users", "roles", "permissions", "rules", "rule_categories"}
                    if required_seed_tables.issubset(table_names):
                        app.logger.info("Database not yet seeded; initializing demo data...")
                        seed_demo_data()
                elif "facts" not in inspect(db.engine).get_table_names():
                    # Older databases may have users and rules but no catalog.
                    # Heal that table without resetting the existing seed data.
                    from .models import Fact
                    from .utils.seed import _seed_fact_catalog

                    Fact.__table__.create(db.engine, checkfirst=True)
                    _seed_fact_catalog()
                    db.session.commit()
            except Exception as e:
                db.session.rollback()
                app.logger.warning("Could not check seed status: %s", e)

            try:
                # Sample care plans for the demo patients, once, on new and
                # existing databases alike (plans used to live in the browser).
                from .utils.seed import seed_demo_treatment_plans

                seed_demo_treatment_plans()
            except Exception as e:
                db.session.rollback()
                app.logger.warning("Could not seed demo treatment plans: %s", e)

    from flask import redirect, render_template, url_for

    @app.get("/")
    def root():
        return redirect(url_for("start"))

    @app.get("/start")
    def start():
        return render_template("start.html")

    @app.get("/health")
    @app.get("/api/health")
    def health():
        # A live Flask process can still have an unreachable or uninitialized DB.
        try:
            db.session.execute(text("SELECT id FROM users LIMIT 1")).first()
        except SQLAlchemyError as exc:
            app.logger.warning("Database readiness failed (%s)", type(exc).__name__)
            response = make_response({"success": False, "data": {"status": "unavailable"}}, 503)
        else:
            response = make_response(success_response(
                data={
                    "status": "ok",
                    "demo_mode": bool(app.config.get("DEMO_MODE", False)),
                    **_database_health_info(app),
                }
            ))
        response.headers["Cache-Control"] = "no-store"
        return response

    app.register_blueprint(auth_bp, url_prefix="/api/auth")
    app.register_blueprint(assessment_bp, url_prefix="/api/assessment")
    app.register_blueprint(assessment_bp, url_prefix="/api/diagnosis", name="diagnosis")
    app.register_blueprint(assessment_bp, url_prefix="/api/conversational", name="conversational")
    app.register_blueprint(assessment_bp, url_prefix="/api/conversation", name="conversation")
    app.register_blueprint(rule_bp, url_prefix="/api/rules")
    app.register_blueprint(fact_bp, url_prefix="/api/facts")
    app.register_blueprint(patient_bp, url_prefix="/api/patients")
    app.register_blueprint(treatment_plan_bp, url_prefix="/api/treatment-plans")
    app.register_blueprint(admin_bp, url_prefix="/api/admin")
    app.register_blueprint(dashboard_bp, url_prefix="/api/dashboard")
    app.register_blueprint(notification_bp, url_prefix="/api/notifications")

    register_error_handlers(app)
    init_dependencies(app)
    _register_cli_commands(app)
    return app


def _resolve_startup_database(app: Flask):
    primary_uri = app.config.get("SQLALCHEMY_DATABASE_URI")
    app.config["DB_PRIMARY_DATABASE_URI"] = primary_uri
    app.config["DB_FALLBACK_ACTIVE"] = False
    require_postgres = bool(app.config.get("REQUIRE_POSTGRES", False))

    if require_postgres and make_url(primary_uri).get_backend_name() != "postgresql":
        raise RuntimeError(
            "REQUIRE_POSTGRES is enabled but DATABASE_URL is not a PostgreSQL URL "
            f"(got {make_url(primary_uri).get_backend_name()}). Set DATABASE_URL in "
            "backend/.env to your Supabase Session pooler URL."
        )

    if str(primary_uri).startswith("sqlite"):
        app.config.pop("SQLALCHEMY_ENGINE_OPTIONS", None)
        _ensure_sqlite_parent_dir_exists(primary_uri)
        app.logger.info("Using local SQLite database: %s", primary_uri)
        return

    try:
        _check_database_connection(primary_uri)
    except SQLAlchemyError as exc:
        if require_postgres or not app.config.get("DB_FALLBACK_ENABLED", False):
            raise

        fallback_uri = app.config.get("DB_FALLBACK_URL")
        _ensure_sqlite_parent_dir_exists(fallback_uri)

        app.config["SQLALCHEMY_DATABASE_URI"] = fallback_uri
        app.config["DB_FALLBACK_ACTIVE"] = True
        app.config["DB_AUTO_CREATE"] = bool(app.config.get("DB_FALLBACK_AUTO_CREATE", True))
        app.config["SEED_DEMO_DATA"] = bool(app.config.get("DB_FALLBACK_SEED", True))

        # SQLite does not support connection pooling
        app.config.pop("SQLALCHEMY_ENGINE_OPTIONS", None)

        app.logger.warning(
            "Primary database unavailable. Falling back to SQLite. "
            "primary_uri=%s fallback_uri=%s error=%s",
            primary_uri,
            fallback_uri,
            exc,
        )
    else:
        app.logger.info("Primary database connection verified. Using configured primary database.")


def _log_active_database(app: Flask):
    """Say plainly which database this process uses, so a wrong .env is obvious."""
    uri = make_url(app.config["SQLALCHEMY_DATABASE_URI"])
    if uri.get_backend_name() == "sqlite":
        app.logger.warning(
            "Using a LOCAL SQLite file, not PostgreSQL/Supabase: %s "
            "(check DATABASE_URL in backend/.env)",
            uri.database,
        )
    else:
        app.logger.info("Database in use: %s", uri.render_as_string(hide_password=True))


def _database_health_info(app: Flask) -> dict:
    uri = make_url(app.config["SQLALCHEMY_DATABASE_URI"])
    info = {
        "database": uri.get_backend_name(),
        "database_fallback_active": bool(app.config.get("DB_FALLBACK_ACTIVE", False)),
    }
    if app.config.get("DEBUG"):
        # Only exposed in local development, to confirm which server is in use.
        info["database_host"] = uri.host or uri.database
    return info


def _check_database_connection(database_uri: str):
    connect_args = {}
    if str(database_uri).startswith("postgresql"):
        timeout = int(os.getenv("DB_CONNECT_TIMEOUT", "10"))
        connect_args["connect_timeout"] = timeout

    engine = create_engine(database_uri, connect_args=connect_args)
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    finally:
        engine.dispose()


def _ensure_sqlite_parent_dir_exists(database_uri: str):
    parsed_url = make_url(database_uri)
    if parsed_url.get_backend_name() != "sqlite":
        return

    database_path = parsed_url.database
    if not database_path or database_path == ":memory:":
        return

    Path(database_path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)

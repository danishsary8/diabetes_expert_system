from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy.engine import make_url

from app import MIGRATIONS_DIR
from app.config import _engine_options
from app.extensions import db


def test_new_schema_is_stamped_at_migration_head(app):
    heads = ScriptDirectory(str(MIGRATIONS_DIR)).get_heads()
    with app.app_context(), db.engine.connect() as conn:
        current = MigrationContext.configure(conn).get_current_heads()
    assert set(current) == set(heads)


def test_transaction_pooler_disables_prepared_statements():
    url = "postgresql+psycopg://postgres.ref:pw@aws-0-region.pooler.supabase.com:6543/postgres"
    assert _engine_options(url)["connect_args"]["prepare_threshold"] is None


def test_session_pooler_keeps_prepared_statements():
    url = "postgresql+psycopg://postgres.ref:pw@aws-0-region.pooler.supabase.com:5432/postgres"
    assert "prepare_threshold" not in _engine_options(url).get("connect_args", {})


def test_health_reports_active_database(app, client):
    monitor = client.head("/health")
    assert monitor.status_code == 200
    assert monitor.data == b""
    data = client.get("/api/health").get_json()["data"]
    expected = make_url(app.config["SQLALCHEMY_DATABASE_URI"]).get_backend_name()
    assert data["database"] == expected
    assert data["database_fallback_active"] is False


def test_postgres_connection_timeout(monkeypatch):
    monkeypatch.setenv("DB_CONNECT_TIMEOUT", "6")
    url = "postgresql+psycopg://localhost/db"
    assert _engine_options(url)["connect_args"] == {"connect_timeout": 6}
    assert "connect_args" not in _engine_options(url + "?connect_timeout=4")
    assert _engine_options("sqlite://") == {}


def test_health_rejects_unavailable_database(client, monkeypatch):
    from sqlalchemy.exc import OperationalError

    def fail_query(*args, **kwargs):
        raise OperationalError("query", {}, Exception("private diagnostics"))

    monkeypatch.setattr(db.session, "execute", fail_query)
    monitor = client.head("/health")
    assert monitor.status_code == 503
    assert monitor.data == b""
    for path in ("/health", "/api/health"):
        response = client.get(path)
        assert response.status_code == 503
        assert response.get_json() == {"success": False, "data": {"status": "unavailable"}}


def test_database_outage_is_reported_without_sensitive_details(app, client, caplog):
    from sqlalchemy.exc import OperationalError

    @app.get("/test/outage/<int:patient_id>")
    def simulate_outage(patient_id):
        raise OperationalError("private_sql", {"patient_id": patient_id}, Exception("connection lost"))

    response = client.get("/test/outage/735194?note=private_query")
    assert response.status_code == 503
    assert response.get_json()["error"]["code"] == "database_unavailable"
    assert "endpoint=simulate_outage method=GET status=503 duration_ms=" in caplog.text
    for value in ("735194", "private_query", "private_sql"):
        assert value not in caplog.text + response.get_data(as_text=True)


def test_access_token_uses_one_database_query(app, patient_auth):
    from sqlalchemy import event
    from app.dependencies import get_auth_service

    with app.app_context():
        statements = []

        def record_query(conn, cursor, statement, parameters, context, executemany):
            statements.append(statement)

        event.listen(db.engine, "before_cursor_execute", record_query)
        try:
            claims = get_auth_service().decode_access_token(patient_auth["access_token"])
        finally:
            event.remove(db.engine, "before_cursor_execute", record_query)
        assert "diagnosis.view_own" in claims["permissions"]
        assert len(statements) == 1

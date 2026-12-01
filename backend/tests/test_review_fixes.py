"""Regression tests for the security fixes from the project review."""
import io

from app.extensions import db
from app.models import DiagnosisResult, Role, User


def _headers(auth):
    return {"Authorization": f"Bearer {auth['access_token']}"}


def test_conversational_complete_needs_login_and_never_saves(client, app, patient_auth):
    answers = {"answers": {"age": 50, "frequent_urination": True, "excessive_thirst": True}}
    for prefix in ("assessment", "diagnosis", "conversational", "conversation"):
        assert client.post(f"/api/{prefix}/complete", json=answers).status_code == 401

    with app.app_context():
        before = db.session.query(DiagnosisResult).count()
    response = client.post("/api/assessment/complete", json=answers, headers=_headers(patient_auth))
    assert response.status_code == 200
    assert "diagnosis_result_id" not in response.get_json()["data"]
    with app.app_context():
        assert db.session.query(DiagnosisResult).count() == before


def test_removed_role_stops_working_with_an_existing_token(client, app, doctor_auth):
    headers = _headers(doctor_auth)
    assert client.get("/api/dashboard/clinical", headers=headers).status_code == 200

    with app.app_context():
        doctor = db.session.query(User).filter_by(email="doctor@example.com").one()
        patient_role = db.session.query(Role).filter_by(name="patient").one()
        doctor.roles = [patient_role]
        db.session.commit()

    # Same, still-valid token: the live role now applies.
    assert client.get("/api/dashboard/clinical", headers=headers).status_code == 403


def test_avatar_rejects_fake_and_oversized_images(client, patient_auth):
    headers = _headers(patient_auth)
    fake = {"file": (io.BytesIO(b"not really a png"), "photo.png")}
    response = client.post("/api/auth/avatar", data=fake, headers=headers, content_type="multipart/form-data")
    assert response.status_code == 400

    big = b"\x89PNG\r\n\x1a\n" + b"0" * (2 * 1024 * 1024)
    response = client.post(
        "/api/auth/avatar",
        data={"file": (io.BytesIO(big), "photo.png")},
        headers=headers,
        content_type="multipart/form-data",
    )
    assert response.status_code == 400

    small = b"\x89PNG\r\n\x1a\n" + b"0" * 64
    response = client.post(
        "/api/auth/avatar",
        data={"file": (io.BytesIO(small), "photo.png")},
        headers=headers,
        content_type="multipart/form-data",
    )
    assert response.status_code == 200


def test_demo_lock_protects_seeded_accounts(client, app, admin_auth):
    app.config["DEMO_LOCK_SEEDED_ACCOUNTS"] = True
    with app.app_context():
        doctor_id = db.session.query(User).filter_by(email="doctor@example.com").one().id
    headers = _headers(admin_auth)

    response = client.patch(f"/api/admin/users/{doctor_id}/status", json={"is_active": False}, headers=headers)
    assert response.status_code == 403
    response = client.patch(f"/api/admin/users/{doctor_id}/roles", json={"roles": ["patient"]}, headers=headers)
    assert response.status_code == 403

    # Accounts a visitor creates can still be managed normally.
    created = client.post(
        "/api/admin/users",
        json={"name": "Visitor test", "email": "visitor@example.org", "password": "visitor123", "role": "patient"},
        headers=headers,
    )
    assert created.status_code in (200, 201)
    new_id = created.get_json()["data"]["id"]
    response = client.patch(f"/api/admin/users/{new_id}/status", json={"is_active": False}, headers=headers)
    assert response.status_code == 200

    with app.app_context():
        assert db.session.get(User, doctor_id).is_active


def test_review_notification_names_the_actual_reviewer(client, app, doctor_auth):
    from app.models import Notification, Patient

    with app.app_context():
        doctor = db.session.query(User).filter_by(email="doctor@example.com").one()
        doctor.name = "Sam Rivera"  # anyone but the old hard-coded "Lina"
        patient_user = db.session.query(User).filter_by(email="patient@example.com").one()
        patient = db.session.query(Patient).filter_by(user_id=patient_user.id).one()
        result = DiagnosisResult(patient_id=patient.id, diagnosis="Prediabetes", certainty=0.9, facts_json={}, triggered_rules_json=[])
        db.session.add(result)
        db.session.commit()
        result_id, patient_user_id = result.id, patient_user.id

    response = client.patch(
        f"/api/diagnosis/{result_id}/review",
        json={"review_note": "Looks fine", "is_urgent": False},
        headers=_headers(doctor_auth),
    )
    assert response.status_code == 200
    with app.app_context():
        note = (
            db.session.query(Notification)
            .filter_by(user_id=patient_user_id, type="review")
            .order_by(Notification.id.desc())
            .first()
        )
        assert note is not None
        assert "Dr. Sam Rivera" in note.message
        assert "Lina" not in note.message


def test_patient_search_treats_wildcards_literally(client, app, doctor_auth):
    with app.app_context():
        from app.models import Patient

        db.session.add(Patient(full_name="Ann_Smith", gender="female"))
        db.session.add(Patient(full_name="AnnXSmith", gender="female"))
        db.session.commit()
    response = client.get("/api/patients", query_string={"search": "ann_s"}, headers=_headers(doctor_auth))
    names = [p["full_name"] for p in response.get_json()["data"]]
    assert "Ann_Smith" in names and "AnnXSmith" not in names


def test_audit_logs_need_audit_permission(client, app, admin_auth, doctor_auth):
    assert client.get("/api/admin/audit-logs", headers=_headers(admin_auth)).status_code == 200
    assert client.get("/api/admin/audit-logs", headers=_headers(doctor_auth)).status_code == 403


def test_notification_lookups_never_raise_after_a_save(app, monkeypatch):
    """They run after the result is committed; a failure must not become a 500."""
    from app.services import diagnosis_service as ds
    from app.repositories.notification_repository import NotificationRepository

    class Boom:
        def __getattr__(self, name):
            raise RuntimeError("database went away")

    with app.test_request_context():
        monkeypatch.setattr(User, "query", Boom())
        assert ds._clinician_user_ids() == []

        class BrokenUser:
            @property
            def name(self):
                raise RuntimeError("lazy load failed")

        assert ds._clinician_display_name(BrokenUser(), {"name": "Nurse Sarah"}) == "Nurse Sarah"

        def explode(*args, **kwargs):
            raise RuntimeError("insert failed")

        monkeypatch.setattr(NotificationRepository, "create_many", explode)
        ds._notify([1], title="t", message="m")  # logged, not raised

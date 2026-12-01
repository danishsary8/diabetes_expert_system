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

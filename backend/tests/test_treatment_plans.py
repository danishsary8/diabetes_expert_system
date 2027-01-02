"""Treatment plans: clinicians write, the plan's own patient reads."""
from app.extensions import db
from app.models import Patient, TreatmentPlan, User


def _h(auth):
    return {"Authorization": f"Bearer {auth['access_token']}"}


def _patient_id(app, email="patient@example.com"):
    with app.app_context():
        user = db.session.query(User).filter_by(email=email).one()
        return db.session.query(Patient).filter_by(user_id=user.id).one().id


def test_demo_plan_is_seeded_for_the_demo_patient(client, app, patient_auth):
    mine = client.get("/api/treatment-plans/mine", headers=_h(patient_auth)).get_json()["data"]
    assert mine["patientRecordId"] == _patient_id(app)
    assert mine["protocolName"]
    assert mine["doctorName"] == "Dr. Lina" or mine["doctorName"]


def test_doctor_creates_plan_and_only_that_patient_sees_it(client, app, doctor_auth, patient_auth):
    with app.app_context():
        other = Patient(full_name="Someone Else", gender="female")
        db.session.add(other)
        db.session.commit()
        other_id = other.id

    created = client.post(
        "/api/treatment-plans",
        json={"patientRecordId": other_id, "protocolName": "Plan for someone else", "tags": ["walk"], "status": "Approved"},
        headers=_h(doctor_auth),
    )
    assert created.status_code == 201
    plan = created.get_json()["data"]
    assert plan["patientName"] == "Someone Else"

    # The demo patient can't open another patient's plan, nor see it listed.
    assert client.get(f"/api/treatment-plans/{plan['id']}", headers=_h(patient_auth)).status_code == 403
    listed = client.get("/api/treatment-plans", headers=_h(patient_auth)).get_json()["data"]
    assert all(p["patientRecordId"] == _patient_id(app) for p in listed)

    # Clinicians see every plan.
    all_plans = client.get("/api/treatment-plans", headers=_h(doctor_auth)).get_json()["data"]
    assert any(p["id"] == plan["id"] for p in all_plans)


def test_patients_cannot_write_plans_and_input_is_validated(client, app, doctor_auth, patient_auth):
    own = _patient_id(app)
    assert client.post("/api/treatment-plans", json={"patientRecordId": own}, headers=_h(patient_auth)).status_code == 403
    assert client.post("/api/treatment-plans", json={}, headers=_h(doctor_auth)).status_code == 400
    assert client.post("/api/treatment-plans", json={"patientRecordId": 99999}, headers=_h(doctor_auth)).status_code == 404
    bad = client.post("/api/treatment-plans", json={"patientRecordId": own, "status": "Hacked"}, headers=_h(doctor_auth))
    assert bad.status_code == 400
    # Ownership can't be smuggled in through the plan details.
    made = client.post(
        "/api/treatment-plans",
        json={"patientRecordId": own, "patientName": "Fake Name", "id": 1, "doctorName": "Fake Doctor"},
        headers=_h(doctor_auth),
    ).get_json()["data"]
    assert made["patientName"] != "Fake Name"
    assert made["doctorName"] != "Fake Doctor"


def test_update_plan(client, app, doctor_auth):
    with app.app_context():
        plan_id = db.session.query(TreatmentPlan).first().id
    response = client.patch(
        f"/api/treatment-plans/{plan_id}", json={"status": "Completed", "phase": "Done"}, headers=_h(doctor_auth)
    )
    assert response.status_code == 200
    body = response.get_json()["data"]
    assert body["status"] == "Completed" and body["phase"] == "Done"


def test_patient_sees_latest_shared_plan_when_newer_drafts_exist(client, app, doctor_auth, patient_auth):
    patient_headers = _h(patient_auth)
    doctor_headers = _h(doctor_auth)
    shared = client.get("/api/treatment-plans/mine", headers=patient_headers).get_json()["data"]

    for status in ("Draft", "Pending Review"):
        response = client.post(
            "/api/treatment-plans",
            headers=doctor_headers,
            json={"patientRecordId": _patient_id(app), "protocolName": "Unpublished", "status": status},
        )
        assert response.status_code == 201
        plan_id = response.get_json()["data"]["id"]
        assert client.get(f"/api/treatment-plans/{plan_id}", headers=doctor_headers).status_code == 200
        assert client.get(f"/api/treatment-plans/{plan_id}", headers=patient_headers).status_code == 403

    latest = client.get("/api/treatment-plans/mine", headers=patient_headers).get_json()["data"]
    assert latest["id"] == shared["id"]
    visible = client.get("/api/treatment-plans", headers=patient_headers).get_json()["data"]
    assert all(plan["status"] in ("Approved", "Completed") for plan in visible)

from datetime import datetime, timedelta, timezone

import pytest

from app.errors import ValidationError
from app.services.patient_service import PatientService


def test_profile_rejects_future_birth_date_without_changing_record(client, patient_auth):
    headers = {"Authorization": f"Bearer {patient_auth['access_token']}"}
    url = "/api/patients/mine"
    before = client.get(url, headers=headers).get_json()["data"]["date_of_birth"]
    response = client.patch(url, headers=headers, json={"date_of_birth": "2999-12-31"})
    assert response.status_code == 400
    assert response.get_json()["error"]["code"] == "validation_error"
    assert client.get(url, headers=headers).get_json()["data"]["date_of_birth"] == before


def test_clinician_birth_date_validation():
    service = PatientService(None)
    today = datetime.now(timezone(timedelta(hours=7))).date()
    for value in (today.isoformat(), "1990-05-02", "02/05/1990", None):
        service._normalize_patient_payload({"date_of_birth": value}, require_full_name=False)
    with pytest.raises(ValidationError):
        service._normalize_patient_payload({"date_of_birth": "31/12/2999"}, require_full_name=False)

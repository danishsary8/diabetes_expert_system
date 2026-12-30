"""Treatment plans: written by clinicians, read by the plan's own patient."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import joinedload

from app.errors import ForbiddenError, NotFoundError, ValidationError
from app.extensions import db
from app.models import Patient, TreatmentPlan
from app.repositories import AuditLogRepository

PLAN_STATUSES = ("Approved", "Pending Review", "Draft", "Completed")
PATIENT_VISIBLE_STATUSES = ("Approved", "Completed")

# Plan content the client may set. Ownership, author, status and timestamps
# are columns and are never taken from this blob.
DETAIL_FIELDS = (
    "protocolName",
    "diagnosis",
    "doctorRole",
    "startDate",
    "estimatedEnd",
    "targetGlucose",
    "targetA1c",
    "pharmacotherapy",
    "adherenceRate",
    "durationWeeks",
    "phase",
    "tags",
    "procedures",
    "medications",
    "milestones",
    "notes",
)
LIST_FIELDS = {"tags", "procedures", "medications", "milestones"}
MAX_LIST_ITEMS = 50
MAX_TEXT = 2000


def _permissions(user: dict) -> set[str]:
    return set(user.get("permissions") or [])


def _user_id(user: dict) -> int | None:
    sub = user.get("sub")
    return int(sub) if sub else None


class TreatmentPlanService:
    def __init__(self, audit_log_repository: AuditLogRepository | None = None):
        self.audit_log_repository = audit_log_repository

    # ---- reads -----------------------------------------------------------

    def list_plans(self, current_user: dict) -> list[dict]:
        query = TreatmentPlan.query.options(
            joinedload(TreatmentPlan.patient), joinedload(TreatmentPlan.created_by)
        ).order_by(TreatmentPlan.created_at.desc(), TreatmentPlan.id.desc())

        if "patient.view" not in _permissions(current_user):
            own = self._own_patient(current_user)
            if not own:
                return []
            query = query.filter(
                TreatmentPlan.patient_id == own.id,
                TreatmentPlan.status.in_(PATIENT_VISIBLE_STATUSES),
            )
        return [self.to_dict(plan) for plan in query.all()]

    def get_mine(self, current_user: dict) -> dict | None:
        own = self._own_patient(current_user)
        if not own:
            return None
        plan = (
            TreatmentPlan.query.options(joinedload(TreatmentPlan.created_by))
            .filter(
                TreatmentPlan.patient_id == own.id,
                TreatmentPlan.status.in_(PATIENT_VISIBLE_STATUSES),
            )
            .order_by(TreatmentPlan.created_at.desc(), TreatmentPlan.id.desc())
            .first()
        )
        return self.to_dict(plan) if plan else None

    def get_plan(self, plan_id: int, current_user: dict) -> dict:
        return self.to_dict(self._get_accessible(plan_id, current_user))

    # ---- writes ----------------------------------------------------------

    def create_plan(self, payload: dict, current_user: dict) -> dict:
        if not isinstance(payload, dict):
            raise ValidationError("Payload must be a JSON object.")
        patient_id = payload.get("patientRecordId") or payload.get("patient_id")
        try:
            patient_id = int(patient_id)
        except (TypeError, ValueError):
            raise ValidationError("Choose the patient this plan is for.") from None
        patient = db.session.get(Patient, patient_id)
        if not patient:
            raise NotFoundError("Patient not found.")

        today = datetime.now(UTC).date()
        details = {
            "startDate": today.isoformat(),
            "estimatedEnd": (today + timedelta(days=90)).isoformat(),
        }
        details.update(self._clean_details(payload))
        plan = TreatmentPlan(
            patient_id=patient.id,
            created_by_user_id=_user_id(current_user),
            status=self._clean_status(payload.get("status"), default="Approved"),
            details_json=details,
        )
        db.session.add(plan)
        db.session.commit()
        self._audit("treatment_plan.create", plan, current_user, {"patient_id": patient.id})
        return self.to_dict(plan)

    def update_plan(self, plan_id: int, payload: dict, current_user: dict) -> dict:
        if not isinstance(payload, dict):
            raise ValidationError("Payload must be a JSON object.")
        plan = db.session.get(TreatmentPlan, plan_id)
        if not plan:
            raise NotFoundError("Treatment plan not found.")
        changes = self._clean_details(payload)
        details = dict(plan.details_json or {})
        details.update(changes)
        plan.details_json = details
        if "status" in payload:
            plan.status = self._clean_status(payload.get("status"), default=plan.status)
            changes["status"] = plan.status
        db.session.commit()
        # Log only the fields that were applied, not whatever the client sent.
        self._audit("treatment_plan.update", plan, current_user, {"fields": sorted(changes)})
        return self.to_dict(plan)

    # ---- helpers ---------------------------------------------------------

    def to_dict(self, plan: TreatmentPlan) -> dict:
        details = dict(plan.details_json or {})
        author = plan.created_by
        patient = plan.patient
        if plan.created_at:
            # Older/seeded plans may lack dates: start when written, 12 weeks long.
            details.setdefault("startDate", plan.created_at.date().isoformat())
            details.setdefault("estimatedEnd", (plan.created_at.date() + timedelta(weeks=12)).isoformat())
        return {
            **details,
            "id": plan.id,
            "patientRecordId": plan.patient_id,
            "patientId": f"P-{plan.patient_id:04d}",
            "patientName": patient.full_name if patient else "Patient",
            "status": plan.status,
            "doctorName": (author.name if author else details.get("doctorName")) or "Care team",
            "doctorRole": details.get("doctorRole") or (author.title if author and author.title else "Attending clinician"),
            "createdAt": plan.created_at.date().isoformat() if plan.created_at else None,
            "updatedAt": plan.updated_at.isoformat() if plan.updated_at else None,
        }

    def _get_accessible(self, plan_id: int, current_user: dict) -> TreatmentPlan:
        plan = db.session.get(TreatmentPlan, plan_id)
        if not plan:
            raise NotFoundError("Treatment plan not found.")
        if "patient.view" in _permissions(current_user):
            return plan
        own = self._own_patient(current_user)
        if own and plan.patient_id == own.id and plan.status in PATIENT_VISIBLE_STATUSES:
            return plan
        raise ForbiddenError("You can only view treatment plans shared with you.")

    @staticmethod
    def _own_patient(current_user: dict) -> Patient | None:
        uid = _user_id(current_user)
        if not uid or "patient.view_own" not in _permissions(current_user):
            return None
        return Patient.query.filter_by(user_id=uid).first()

    @staticmethod
    def _clean_status(value, *, default: str) -> str:
        if value in (None, ""):
            return default
        if value not in PLAN_STATUSES:
            raise ValidationError(f"Status must be one of: {', '.join(PLAN_STATUSES)}.")
        return value

    @staticmethod
    def _clean_details(payload: dict) -> dict:
        cleaned = {}
        for key in DETAIL_FIELDS:
            if key not in payload:
                continue
            value = payload[key]
            if key in LIST_FIELDS:
                if value is None:
                    value = []
                if not isinstance(value, list):
                    raise ValidationError(f"'{key}' must be a list.")
                if len(value) > MAX_LIST_ITEMS:
                    raise ValidationError(f"'{key}' can have at most {MAX_LIST_ITEMS} items.")
            elif value is not None:
                value = str(value).strip()[:MAX_TEXT]
            cleaned[key] = value
        return cleaned

    def _audit(self, action: str, plan: TreatmentPlan, current_user: dict, metadata: dict) -> None:
        if self.audit_log_repository:
            self.audit_log_repository.create(
                action=action,
                entity_type="treatment_plan",
                entity_id=str(plan.id),
                actor_user_id=_user_id(current_user),
                metadata=metadata,
            )

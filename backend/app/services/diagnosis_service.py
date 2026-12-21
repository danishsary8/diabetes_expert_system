from __future__ import annotations

from flask import current_app

from app.errors import ForbiddenError, NotFoundError, ValidationError
from app.extensions import db
from app.expert_system.final_assessment import generate_final_assessment
from app.expert_system.inference_engine import run_inference
from app.expert_system.patient_messaging import (
    rewrite_recommendation,
    rewrite_recommendation_bilingual,
)
from app.models.entities import utc_now
from app.services.diagnosis_report_service import render_diagnosis_report_pdf, render_khmer_report_weasyprint
from app.services.diagnosis_input import DiagnosisInputMixin
from app.services.diagnosis_presentation import DiagnosisPresentationMixin
from app.utils.i18n import pick

# Bilingual generated-text catalogs ({en, km} entries under app/locales/).
DT = "diagnosis_texts"



# These helpers run after a result is already saved, so like _notify they
# never raise: a failure is logged and the request still succeeds.


def _clinician_user_ids() -> list[int]:
    """Active doctors and nurses: who hears about urgent or submitted cases."""
    from flask import current_app

    from app.models import Role, User

    try:
        users = User.query.join(User.roles).filter(Role.name.in_(("doctor", "nurse")), User.is_active.is_(True)).all()
        return [u.id for u in users]
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Could not look up clinicians to notify")
        return []


def _clinician_display_name(user, current_user: dict | None = None) -> str:
    """"Dr. Lina" for doctors; nurses and others by name, never a made-up title."""
    from flask import current_app

    fallback = (current_user or {}).get("name") or "Your care team"
    try:
        name = (user.name if user else None) or fallback
        role_names = {r.name for r in user.roles} if user else set((current_user or {}).get("roles") or [])
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Could not look up the clinician's name")
        return fallback
    if "doctor" in role_names and not name.lower().startswith("dr."):
        return f"Dr. {name}"
    return name


def _notify(user_ids, **notification) -> None:
    """Best-effort: a notification failure must never undo a saved result,
    but it is logged instead of silently ignored."""
    from flask import current_app

    from app.dependencies import get_notification_repository

    if not user_ids:
        return
    try:
        get_notification_repository().create_many(user_ids=user_ids, **notification)
    except Exception:
        db.session.rollback()
        current_app.logger.exception("Could not send notification %r", notification.get("title"))

class DiagnosisService(DiagnosisInputMixin, DiagnosisPresentationMixin):
    ALLOWED_ASSESSMENT_MODES = {"screening", "diagnostic"}

    def __init__(self, rule_repository, diagnosis_repository, assessment_repository, patient_repository, audit_log_repository=None):
        self.rule_repository = rule_repository
        self.diagnosis_repository = diagnosis_repository
        self.assessment_repository = assessment_repository
        self.patient_repository = patient_repository
        self.audit_log_repository = audit_log_repository

    def evaluate(self, payload: dict, current_user: dict) -> dict:
        if not isinstance(payload, dict):
            raise ValidationError("A JSON object is required.")

        user_id = int(current_user.get("sub")) if current_user and current_user.get("sub") else None
        user_roles = set(current_user.get("roles") or [current_user.get("role")])

        normalized_payload = self._normalize_assessment_payload(payload)
        questionnaire_answers = self._extract_questionnaire_answers(payload)
        patient_id = self._resolve_patient_id(payload=payload, current_user=current_user, user_roles=user_roles)
        mode = self._resolve_assessment_mode(payload.get("mode"), normalized_payload)

        save_to_db = bool(payload.get("save", True)) and not bool(payload.get("preview", False))
        patient_note = str(payload.get("patient_note") or "").strip()
        is_clinician = any(r in user_roles for r in ["doctor", "nurse", "admin", "superadmin", "super_admin"])
        
        # Clinician assessments are inherently recorded/submitted by the care team.
        # Patient assessments auto-save to their chart, but submitted_to_care_team is False until explicitly sent to doctor.
        if is_clinician:
            submitted_to_care_team = True
        else:
            submitted_to_care_team = bool(payload.get("submitted_to_care_team", False))

        session = None
        diagnosis_record = None

        if save_to_db:
            session = self.assessment_repository.create_session(
                patient_id=patient_id,
                submitted_by_user_id=user_id,
                mode=mode,
                status="submitted_to_care_team" if submitted_to_care_team else "submitted",
            )
            answer_records = self._build_assessment_answer_records(payload)
            self.assessment_repository.save_answers(session, answer_records)

        # Doctor-managed fact knowledge (weights / type indications / flags)
        # participates in the reasoning from this run onward.
        self._refresh_fact_overlay()

        try:
            result = run_inference(normalized_payload, self.rule_repository.list_rules())
            result = self._enrich_inference_result(result, normalized_payload)
            # Persist the type pattern inside the explanation trace so saved
            # results keep it (the DB has no dedicated suspected_type column).
            trace = dict(result.get("explanation_trace") or {})
            if result.get("suspected_type") is not None:
                trace["suspected_type"] = result.get("suspected_type")
            # Adaptive final assessment (patterns / evidence / uncertainty /
            # next step) rides along in the response AND the persisted
            # explanation trace so saved results keep it.
            adaptive = generate_final_assessment(normalized_payload)
            result["adaptive_assessment"] = adaptive
            trace["adaptive_assessment"] = adaptive
            if patient_note:
                trace["patient_note"] = patient_note
            if submitted_to_care_team and save_to_db:
                trace["submitted_to_care_team"] = True
                trace["submitted_to_care_team_at"] = utc_now().isoformat()
            result["explanation_trace"] = trace

            is_urgent, urgent_reasons = self._derive_urgency(normalized_payload, result)
            urgent_reason_en = pick(urgent_reasons, lang="en") if urgent_reasons else None

            if save_to_db and session:
                diagnosis_record = self.diagnosis_repository.create_result(
                    assessment_session_id=session.id,
                    patient_id=patient_id,
                    diagnosed_by_user_id=user_id,
                    diagnosis=result["diagnosis"],
                    certainty=result["certainty"],
                    recommendation=result["recommendation"],
                    facts=result["facts"],
                    questionnaire_answers=questionnaire_answers,
                    triggered_rules=result["triggered_rules"],
                    explanation_trace=trace,
                    is_urgent=is_urgent,
                    urgent_reason=urgent_reason_en,
                )
                self.assessment_repository.mark_completed(session)
        except Exception:
            if save_to_db and session:
                self.assessment_repository.mark_failed(session)
            raise

        if save_to_db and diagnosis_record and self.audit_log_repository:
            self.audit_log_repository.create(
                action="diagnosis.submit_to_care_team" if submitted_to_care_team else "diagnosis.create",
                entity_type="diagnosis_result",
                entity_id=str(diagnosis_record.id),
                actor_user_id=user_id,
                metadata={
                    "diagnosis": result["diagnosis"],
                    "certainty": result["certainty"],
                    "patient_id": patient_id,
                    "assessment_session_id": session.id if session else None,
                    "assessment_mode": mode,
                    "is_urgent": is_urgent,
                    "patient_note": patient_note or None,
                },
            )

        if save_to_db and diagnosis_record:
            patient_name = diagnosis_record.patient.full_name if diagnosis_record.patient else f"Patient #{patient_id}"
            meta = {"diagnosis_id": diagnosis_record.id, "patient_id": patient_id}

            # 1. A clinician assessed the patient: tell the patient.
            if is_clinician and diagnosis_record.patient and diagnosis_record.patient.user_id:
                patient_user_id = diagnosis_record.patient.user_id
                if patient_user_id != user_id:
                    by = _clinician_display_name(diagnosis_record.diagnosed_by_user, current_user)
                    _notify(
                        [patient_user_id],
                        title=f"New assessment by {by}",
                        message=f"{by} has completed a clinical assessment for you ({result['diagnosis']}).",
                        type="diagnosis",
                        link=f"/diagnosis/result?diagnosis_result_id={diagnosis_record.id}",
                        metadata=meta,
                    )

            # 2. Urgent result: alert every clinician.
            if is_urgent:
                _notify(
                    _clinician_user_ids(),
                    title=f"Urgent triage alert: {patient_name}",
                    message=f"{patient_name} assessed with acute condition: {result['diagnosis']} ({round(result['certainty'] * 100)}% certainty).",
                    type="urgent",
                    link="/review",
                    metadata=meta,
                )
            # 3. The patient sent it to the care team.
            elif not is_clinician and submitted_to_care_team:
                _notify(
                    _clinician_user_ids(),
                    title=f"Review requested: {patient_name}",
                    message=f"{patient_name} submitted an assessment for doctor review ({result['diagnosis']}).",
                    type="diagnosis",
                    link="/review",
                    metadata=meta,
                )

        response = dict(result)
        response["diagnosis_result_id"] = diagnosis_record.id if diagnosis_record else None
        response["assessment_session_id"] = session.id if session else None
        response["is_draft"] = not save_to_db
        response["is_submitted_to_care_team"] = bool(submitted_to_care_team) if save_to_db else False
        response["is_clinician_assessment"] = is_clinician
        response["patient_note"] = patient_note
        response["provided_payload"] = payload
        response["assessment_mode"] = mode
        response["patient_id"] = patient_id
        response["is_urgent"] = is_urgent
        response["urgent_reason"] = urgent_reason_en
        response["urgent_reason_km"] = pick(urgent_reasons, lang="km") if urgent_reasons else None
        response["questionnaire_answers"] = questionnaire_answers
        return response

    def submit_to_care_team(self, payload: dict, current_user: dict) -> dict:
        """Submit assessment to the care team, saving it to patient history, attaching
        patient note, and alerting clinical staff."""
        if not isinstance(payload, dict):
            raise ValidationError("A JSON object is required.")

        user_id = int(current_user.get("sub")) if current_user and current_user.get("sub") else None
        patient_note = str(payload.get("patient_note") or "").strip()
        diagnosis_result_id = payload.get("diagnosis_result_id")

        if diagnosis_result_id:
            result = self._get_accessible_result(int(diagnosis_result_id), current_user)

            trace = dict(result.explanation_trace_json or {})
            trace["submitted_to_care_team"] = True
            trace["submitted_to_care_team_at"] = utc_now().isoformat()
            if patient_note:
                trace["patient_note"] = patient_note
            result.explanation_trace_json = trace

            if result.assessment_session:
                result.assessment_session.status = "submitted"
                result.assessment_session.submitted_at = utc_now()

            db.session.commit()

            if self.audit_log_repository:
                self.audit_log_repository.create(
                    action="diagnosis.submit_to_care_team",
                    entity_type="diagnosis_result",
                    entity_id=str(result.id),
                    actor_user_id=user_id,
                    metadata={
                        "patient_note": patient_note or None,
                        "is_urgent": result.is_urgent,
                        "diagnosis": result.diagnosis,
                    },
                )

            # Alert the care team about the submitted assessment.
            patient_name = result.patient.full_name if result.patient else f"Patient #{result.patient_id}"
            _notify(
                _clinician_user_ids(),
                title=f"Review requested: {patient_name}",
                message=f"{patient_name} submitted an assessment for doctor review ({result.diagnosis}).",
                type="diagnosis",
                link="/review",
                metadata={"diagnosis_id": result.id, "patient_id": result.patient_id},
            )

            serialized = self.diagnosis_repository.serialize_result(result)
            return self._rebuild_persisted_response(serialized)

        # Fresh evaluation submitted to care team
        raw_payload = payload.get("payload") if isinstance(payload.get("payload"), dict) else payload
        eval_payload = dict(raw_payload)
        eval_payload["save"] = True
        eval_payload["preview"] = False
        eval_payload["patient_note"] = patient_note
        eval_payload["submitted_to_care_team"] = True
        return self.evaluate(eval_payload, current_user=current_user)

    def latest_dashboard_results(self, current_user: dict) -> list[dict]:
        patient_id = self._resolve_patient_id(payload={}, current_user=current_user, user_roles={"patient"})
        result = self.diagnosis_repository.latest_dashboard_result(patient_id)
        if result is None:
            return []
        if result["recommendation"]:
            result["recommendation"] = rewrite_recommendation(str(result["recommendation"]))
        return [result]

    def list_my_results(self, current_user: dict, limit: int = 100) -> list[dict]:
        patient_id = self._resolve_patient_id(payload={}, current_user=current_user, user_roles={"patient"})
        safe_limit = min(max(1, int(limit or 100)), 200)
        return [
            self._normalize_persisted_texts(row)
            for row in self.diagnosis_repository.list_by_patient_id(patient_id, limit=safe_limit)
        ]

    def list_review_results(self, limit: int = 100, page: int = 1) -> tuple[list[dict], int]:
        safe_limit = max(1, min(int(limit or 100), 300))
        rows, total = self.diagnosis_repository.paginate_recent(page=page, limit=safe_limit)
        return [
            self._normalize_persisted_texts(row)
            for row in rows
        ], total

    def _get_accessible_result(self, diagnosis_result_id: int, current_user: dict):
        result = self.diagnosis_repository.get_result(diagnosis_result_id)
        if not result:
            raise NotFoundError("Diagnosis result not found.")
        permissions = set(current_user.get("permissions") or [])
        if not permissions.intersection({"diagnosis.review_any", "patient.view"}):
            patient = self.patient_repository.get_patient_by_user_id(int(current_user["sub"]))
            if not patient or result.patient_id != patient.id:
                raise ForbiddenError("You cannot access another patient's assessment.")
        return result

    def get_result(self, diagnosis_result_id: int, current_user: dict) -> dict:
        result = self._get_accessible_result(diagnosis_result_id, current_user)
        serialized = self.diagnosis_repository.serialize_result(result)
        return self._rebuild_persisted_response(serialized)

    def _rebuild_persisted_response(self, data: dict) -> dict:
        """Rebuild the full assessment response from a persisted result row so
        viewing a saved result (history / My Results → Medical Assessment
        Report) renders exactly the same derived fields the original evaluate
        response carried: matched symptoms, risk factors, key labs, evidence
        completeness, bilingual summaries and structured recommendations."""
        data = self._normalize_persisted_texts(data)

        facts = data.get("facts") if isinstance(data.get("facts"), dict) else {}
        trace = data.get("explanation_trace") if isinstance(data.get("explanation_trace"), dict) else {}
        normalized_payload = self._reconstruct_normalized_payload(facts, data.get("questionnaire_answers"))

        pseudo_result = {
            "diagnosis": data.get("diagnosis"),
            "certainty": data.get("certainty"),
            "recommendation": data.get("recommendation"),
            "facts": facts,
            "triggered_rules": data.get("triggered_rules") or [],
            "explanation_trace": trace,
        }
        enriched = self._apply_presentation_fields(pseudo_result, normalized_payload)

        # Persisted values are authoritative — rules or message catalogs may
        # have changed since the assessment originally ran.
        try:
            certainty = float(data.get("certainty") or 0)
        except (TypeError, ValueError):
            certainty = 0.0
        enriched["id"] = data.get("id")
        enriched["diagnosis"] = data.get("diagnosis")
        enriched["certainty"] = certainty
        enriched["certainty_percent"] = self._to_percent(certainty)
        enriched["confidence_level"] = self._resolve_confidence_level(enriched["certainty_percent"])
        enriched["recommendation"] = data.get("recommendation")
        enriched["is_urgent"] = bool(data.get("is_urgent"))
        enriched["urgent_reason"] = data.get("urgent_reason")
        if enriched["is_urgent"] and not data.get("urgent_reason_km"):
            _, urgent_reasons = self._derive_urgency(normalized_payload, enriched)
            if urgent_reasons:
                enriched["urgent_reason_km"] = pick(urgent_reasons, lang="km")

        # Values preserved inside the explanation trace at save time.
        enriched["suspected_type"] = trace.get("suspected_type")
        enriched["adaptive_assessment"] = trace.get("adaptive_assessment")
        confidence_trace = trace.get("confidence_calculation") if isinstance(trace.get("confidence_calculation"), dict) else {}
        enriched["confidence_calibration"] = confidence_trace.get("calibration")
        if confidence_trace.get("context_note"):
            enriched["context_note"] = confidence_trace["context_note"]
        if confidence_trace.get("conclusion_scores"):
            enriched["all_conclusions"] = confidence_trace["conclusion_scores"]

        # Row metadata (ids, names, review state, session, timestamps…).
        enriched["diagnosis_result_id"] = data.get("id")
        for key in (
            "assessment_session_id",
            "assessment_session",
            "patient_id",
            "patient_name",
            "diagnosed_by_user_id",
            "diagnosed_by_name",
            "reviewed_by_user_id",
            "reviewed_by_name",
            "review_note",
            "reviewed_at",
            "created_at",
            "questionnaire_answers",
            "is_clinician_assessment",
            "is_submitted_to_care_team",
            "patient_note",
            "submitted_to_care_team_at",
        ):
            if key in data:
                enriched[key] = data[key]
        if isinstance(enriched.get("assessment_session"), dict):
            enriched["assessment_mode"] = enriched["assessment_session"].get("mode")

        return enriched

    @staticmethod
    def _reconstruct_normalized_payload(facts: dict, questionnaire_answers) -> dict:
        """Approximate the normalized assessment payload the result was run
        with, from the persisted facts (normalized input + derived facts) and
        the raw questionnaire answers."""
        # Mirrored fact twins (fasting_glucose ↔ fasting_plasma_glucose,
        # family_history ↔ family_history_diabetes, …) describe the SAME input
        # fact — the fact preparer stores both. Keep only the canonical key so
        # lab counts / risk labels match what the original payload produced.
        mirrored_twin_keys = {
            "fasting_plasma_glucose": "fasting_glucose",
            "a1c": "hba1c",
            "two_hour_ogtt_75g": "2h_ogtt_75g",
            "fact_1h_ogtt_75g": "one_hour_ogtt_75g",
            "polyuria": "frequent_urination",
            "polydipsia": "excessive_thirst",
            "no_lab_values_available": "no_labs_available",
            "family_history_diabetes": "family_history",
            "physical_activity_low": "sedentary_lifestyle",
        }
        payload = {}
        for key, value in (facts or {}).items():
            canonical = mirrored_twin_keys.get(key)
            if canonical and canonical in facts:
                continue
            payload[key] = value

        answers = questionnaire_answers.get("answers") if isinstance(questionnaire_answers, dict) else None
        if isinstance(answers, dict):
            for key, value in answers.items():
                if key not in payload and value not in (None, ""):
                    payload[str(key)] = value

        # The risk-factor collector expects the grouped `risk_factors` dict the
        # original payload carried; rebuild it from the flat booleans.
        risk_keys = (
            "family_history",
            "sedentary_lifestyle",
            "obesity",
            "hypertension",
            "gestational_history",
            "smoking",
            "high_cholesterol",
            "pcos_history",
            "ethnicity_high_risk",
        )
        risk_factors = {key: payload[key] for key in risk_keys if payload.get(key) not in (None, "", False)}
        if risk_factors:
            payload["risk_factors"] = risk_factors

        return payload

    def _normalize_persisted_texts(self, payload: dict) -> dict:
        """Rewrite clinical recommendation strings stored in older results so
        history records display with the same patient-friendly bilingual text
        as fresh assessments."""
        data = dict(payload or {})
        if data.get("recommendation"):
            data["recommendation"] = rewrite_recommendation(str(data["recommendation"]))

        if not data.get("recommendations"):
            trace_recommendations = ((data.get("explanation_trace") or {}).get("recommendations") or [])
            if isinstance(trace_recommendations, list) and trace_recommendations:
                data["recommendations"] = trace_recommendations

        data["recommendations"] = self._bilingualize_recommendations(data.get("recommendations"))

        trace = data.get("explanation_trace")
        if isinstance(trace, dict) and isinstance(trace.get("recommendations"), list):
            trace = dict(trace)
            trace["recommendations"] = self._bilingualize_recommendations(trace.get("recommendations"))
            data["explanation_trace"] = trace
        return data

    @staticmethod
    def _bilingualize_recommendations(items) -> list:
        """Attach Khmer `text_km` to every recommendation entry (idempotent —
        already-rewritten strings resolve through the catalog value index)."""
        out = []
        for item in items or []:
            if isinstance(item, dict):
                bi = rewrite_recommendation_bilingual(str(item.get("text") or ""))
                out.append({**item, "text": bi["en"], "text_km": bi.get("km", "")})
            elif isinstance(item, str):
                bi = rewrite_recommendation_bilingual(item)
                out.append({"text": bi["en"], "text_km": bi.get("km", "")})
            else:
                out.append(item)
        return out

    def generate_report_pdf(self, diagnosis_result_id: int, current_user: dict, lang: str = "en") -> tuple[bytes, str]:
        result = self._get_accessible_result(diagnosis_result_id, current_user)

        report_config = {
            "REPORT_CLINIC_NAME": current_app.config.get("REPORT_CLINIC_NAME"),
            "REPORT_CLINIC_ADDRESS": current_app.config.get("REPORT_CLINIC_ADDRESS"),
            "REPORT_CLINIC_PHONE": current_app.config.get("REPORT_CLINIC_PHONE"),
            "REPORT_CLINIC_EMAIL": current_app.config.get("REPORT_CLINIC_EMAIL"),
        }

        # Use WeasyPrint for Khmer — Pango/HarfBuzz handles complex text shaping
        if str(lang).lower().strip() == "km":
            try:
                return render_khmer_report_weasyprint(result, config=report_config)
            except Exception:
                # Fallback to ReportLab if WeasyPrint fails
                pass

        return render_diagnosis_report_pdf(
            result,
            lang=lang,
            config=report_config,
        )

    def review_result(self, diagnosis_result_id: int, payload: dict, current_user: dict) -> dict:
        if not isinstance(payload, dict):
            raise ValidationError("A JSON object is required.")

        result = self.diagnosis_repository.get_result(diagnosis_result_id)
        if not result:
            raise NotFoundError("Diagnosis result not found.")

        reviewer_user_id = int(current_user.get("sub")) if current_user and current_user.get("sub") else None
        if not reviewer_user_id:
            raise ValidationError("Invalid reviewer context.")

        review_note = None
        if "review_note" in payload:
            review_note = str(payload.get("review_note") or "").strip() or None

        is_urgent = None
        if "is_urgent" in payload:
            is_urgent = self._as_bool(payload.get("is_urgent"))

        urgent_reason = None
        if "urgent_reason" in payload:
            urgent_reason = str(payload.get("urgent_reason") or "").strip() or None

        if is_urgent is True and not urgent_reason:
            raise ValidationError("urgent_reason is required when is_urgent is true.")

        if review_note is None and is_urgent is None and urgent_reason is None:
            raise ValidationError("At least one review field is required.")

        updated = self.diagnosis_repository.update_review(
            result,
            reviewed_by_user_id=reviewer_user_id,
            review_note=review_note,
            is_urgent=is_urgent,
            urgent_reason=urgent_reason,
            reviewed_at=utc_now(),
        )

        if self.audit_log_repository:
            self.audit_log_repository.create(
                action="diagnosis.review",
                entity_type="diagnosis_result",
                entity_id=str(diagnosis_result_id),
                actor_user_id=reviewer_user_id,
                metadata={
                    "is_urgent": updated.is_urgent,
                    "review_note": bool(updated.review_note),
                },
            )

        if updated.patient and updated.patient.user_id:
            # Name whoever actually reviewed it (this used to always say "Dr. Lina").
            from app.models import User

            try:
                reviewer = db.session.get(User, reviewer_user_id)
            except Exception:
                db.session.rollback()
                reviewer = None
            by = _clinician_display_name(reviewer, current_user)
            _notify(
                [updated.patient.user_id],
                title="Your assessment was reviewed",
                message=f"{by} reviewed your recent health summary ({updated.diagnosis}) and updated your care recommendations.",
                type="review",
                link="/my-results",
                metadata={"diagnosis_id": updated.id, "diagnosis": updated.diagnosis},
            )

        return self.diagnosis_repository.serialize_result(updated)

    def _resolve_patient_id(self, payload: dict, current_user: dict, user_roles: set[str]) -> int:
        if "patient" in user_roles:
            patient_id = self._as_optional_int(current_user.get("patient_id"), field_name="patient_id")
            if not patient_id and current_user.get("sub"):
                patient = self.patient_repository.get_patient_by_user_id(int(current_user["sub"]))
                patient_id = patient.id if patient else None
            if not patient_id:
                raise ValidationError("Patient profile is not linked to this account.")
            return patient_id

        patient_id = self._as_optional_int(payload.get("patient_id"), field_name="patient_id")
        if not patient_id:
            raise ValidationError("patient_id is required for clinician assessments.")

        patient = self.patient_repository.get_patient(patient_id)
        if not patient:
            raise NotFoundError("Patient not found.")
        return patient_id

    def get_rule_explanation(self, rule_identifier: str) -> dict:
        """Retrieve explanation/doctor guidance for a rule by ID, code, or name."""
        from app.models import Rule
        from sqlalchemy import func

        raw = str(rule_identifier or "").strip()
        rule = None
        if raw.isdigit():
            rule = Rule.query.filter_by(id=int(raw)).first()
        if not rule:
            rule = Rule.query.filter(func.lower(Rule.code) == raw.lower()).first()
        if not rule:
            rule = Rule.query.filter(func.lower(Rule.name) == raw.lower()).first()
        if not rule:
            cleaned = (
                raw.lower()
                .replace("v2 diagnosis:", "")
                .replace("v2 recommendation:", "")
                .replace("v2 pattern:", "")
                .replace("v2 type 2 pattern:", "")
                .replace("classification:", "")
                .replace("v2:", "")
                .strip()
            )
            rule = Rule.query.filter(func.lower(Rule.name).contains(cleaned)).first()

        if not rule:
            return {
                "found": False,
                "name": raw,
                "description": "",
                "explanation": "",
            }

        explanation = str(rule.explanation_text or rule.explanation or "").strip()
        return {
            "found": True,
            "id": rule.id,
            "code": rule.code,
            "name": rule.name,
            "description": rule.description or "",
            "explanation": explanation,
        }


"""Turning an inference result into what people read: explanation,
confidence, recommendations and summary, for DiagnosisService.

Moved verbatim out of diagnosis_service.py; behaviour is unchanged."""

from __future__ import annotations

from app.extensions import db
from app.expert_system.symptom_confidence import calculate_symptom_confidence
from app.expert_system.symptom_database import apply_fact_overlay, clear_fact_overlay
from app.repositories import FactRepository
from app.expert_system.patient_messaging import (
    NOTE_NO_LABS_COMPLETENESS_KEY,
    NOTE_URGENT_SAFETY_KEY,
    note_bilingual,
    rewrite_recommendation_bilingual,
)
from app.utils.i18n import SUPPORTED_LANGUAGES, bilingual, join_bilingual, text

# Bilingual generated-text catalogs ({en, km} entries under app/locales/).
DT = "diagnosis_texts"


class DiagnosisPresentationMixin:
    """Mixin for DiagnosisService; methods use the service's repositories via self."""

    def _enrich_inference_result(self, result: dict, normalized_payload: dict) -> dict:
        enriched = dict(result or {})

        # ── Symptom-based confidence fallback for symptom-only / low-certainty assessments ──
        symptoms_dict = {
            key: True for key in [
                "frequent_urination", "excessive_thirst", "excessive_hunger", "weight_loss",
                "unexplained_weight_loss", "fatigue", "blurred_vision", "slow_healing", "nausea",
                "vomiting", "abdominal_pain", "sweating", "shaking", "dizziness",
                "tingling_hands_feet", "frequent_infections", "acanthosis_nigricans", "irritability",
                "recurrent_uti_yeast", "bed_wetting", "fruity_breath", "deep_rapid_breathing",
                "burning_sensation", "numbness", "itchy_skin", "weakness", "difficulty_seeing"
            ] if normalized_payload.get(key) is True
        }
        risk_dict = {
            key: True for key in [
                "family_history", "family_history_diabetes", "obesity", "hypertension",
                "sedentary_lifestyle", "gestational_history", "smoking", "high_cholesterol",
                "pcos_history", "ethnicity_high_risk"
            ] if normalized_payload.get(key) is True
        }

        current_certainty = float(enriched.get("certainty", 0) or 0)
        symptom_conf = calculate_symptom_confidence(
            symptoms=symptoms_dict,
            age=normalized_payload.get("age"),
            risk_factors=risk_dict,
        )
        symptom_score = float(symptom_conf.get("confidence_score", 0) or 0)
        confidence_trace = (enriched.get("explanation_trace") or {}).get("confidence_calculation") or {}
        top_conclusion = str(confidence_trace.get("top_conclusion") or "")
        has_lab_evidence = any(
            key in normalized_payload
            for key in ("fasting_glucose", "fasting_plasma_glucose", "hba1c", "one_hour_ogtt_75g", "2h_ogtt_75g", "random_plasma_glucose")
        )
        allow_symptom_fallback = (
            not has_lab_evidence
            and top_conclusion in {"", "classic_symptoms", "symptom_only_screening"}
        )
        symptom_score = min(symptom_score, 0.72)

        # Symptoms can strengthen a symptom-only screen, but never override a
        # lab-calibrated score. The cap preserves its screening-only meaning.
        if allow_symptom_fallback and (symptoms_dict or risk_dict) and symptom_score > current_certainty:
            current_certainty = symptom_score
            enriched["certainty"] = round(current_certainty, 2)
            calibration = dict(enriched.get("confidence_calibration") or confidence_trace.get("calibration") or {})
            calibration.update({
                "method": "evidence_agreement_v1",
                "calibrated_score": round(current_certainty, 4),
                "status": "screening_only",
                "independent_evidence_count": len(symptoms_dict),
                "evidence": sorted(symptoms_dict),
                "limiting_factors": ["no_laboratory_confirmation"],
                "requires_confirmation": True,
                "meaning": "Evidence agreement score; not measured clinical accuracy or disease probability.",
            })
            enriched["confidence_calibration"] = calibration
            confidence_trace["calibration"] = calibration
            confidence_trace["certainty"] = round(current_certainty, 4)
            if enriched.get("diagnosis") in (None, "", "No strong diabetes indication", "Insufficient evidence for diabetes indication"):
                if current_certainty >= 0.70:
                    enriched["diagnosis"] = "Suspected Diabetes (Classic Symptoms)"
                elif current_certainty >= 0.45:
                    enriched["diagnosis"] = "Possible Early Signs of Diabetes"
                elif current_certainty >= 0.25:
                    if len(symptoms_dict) == 1 and not risk_dict:
                        enriched["diagnosis"] = "Isolated Symptom — Non-Specific (Consider Other Causes)"
                    else:
                        enriched["diagnosis"] = "Elevated Diabetes Risk — Screening Recommended"
                else:
                    enriched["diagnosis"] = "Routine Diabetes Screening Recommended"

        if symptom_conf.get("differential_diagnoses"):
            enriched["differential_diagnoses"] = symptom_conf["differential_diagnoses"]

        return self._apply_presentation_fields(enriched, normalized_payload)

    def _refresh_fact_overlay(self) -> None:
        """Overlay doctor-managed fact knowledge (Fact catalog) over the static
        symptom knowledge so edited weights / type indications / flags drive
        the reasoning. Falls back to the static catalog if the DB is not
        reachable (rule sandbox, bare test harness)."""
        try:
            apply_fact_overlay(FactRepository().get_active_fact_map())
        except Exception:
            clear_fact_overlay()

    def _fact_education(self, matched_symptoms, matched_risk_factors) -> list[dict]:
        """Doctor-managed education (meaning/prevention, EN + KM) for the
        symptoms and risk factors this assessment matched. Rendered by the
        report's symptom guide cards instead of the compiled locale strings.
        Rebuilt on every result load, so doctor edits show on old reports too."""
        try:
            rows = FactRepository().list_facts(status="active")
        except Exception:
            return []
        if not rows:
            return []
        wanted = {str(label or "").strip().lower() for label in list(matched_symptoms) + list(matched_risk_factors)}
        wanted.discard("")
        education = []
        for row in rows:
            match_labels = {str(row.get("label") or "").strip().lower()}
            for alias in row.get("aliases") or []:
                readable = self._to_readable_label(alias).strip().lower()
                if readable:
                    match_labels.add(readable)
            if match_labels & wanted:
                education.append({
                    "key": row.get("key"),
                    "label": row.get("label"),
                    "label_km": row.get("label_km"),
                    "medical_term": row.get("medical_term"),
                    "meaning": row.get("meaning"),
                    "meaning_km": row.get("meaning_km"),
                    "prevention": row.get("prevention"),
                    "prevention_km": row.get("prevention_km"),
                })
        education.sort(key=lambda item: str(item.get("label") or ""))
        return education

    def _apply_presentation_fields(self, enriched: dict, normalized_payload: dict) -> dict:
        """Compute every presentation field the result report renders — matched
        symptoms/risk factors, evidence completeness, bilingual summaries and
        structured recommendations. Runs at evaluate time AND when rebuilding a
        persisted result from the database, so a saved assessment displays
        exactly like the original assessment output."""
        matched_symptoms = self._collect_matched_symptoms(normalized_payload)
        matched_risk_factors = self._collect_matched_risk_factors(normalized_payload)

        current_certainty = float(enriched.get("certainty", 0) or 0)
        certainty_percent = self._to_percent(current_certainty)
        confidence_level = self._resolve_confidence_level(certainty_percent)

        completeness = self._calculate_evidence_completeness(
            normalized_payload=normalized_payload,
            matched_symptoms=matched_symptoms,
            matched_risk_factors=matched_risk_factors,
        )
        urgent_priority = self._should_apply_urgent_priority(enriched, normalized_payload)

        missing_inputs = []
        if "fasting_glucose" not in normalized_payload:
            missing_inputs.append("fasting_glucose")
        if "hba1c" not in normalized_payload:
            missing_inputs.append("hba1c")

        provided_inputs = {
            "fasting_glucose": "fasting_glucose" in normalized_payload,
            "hba1c": "hba1c" in normalized_payload,
            "one_hour_ogtt_75g": "one_hour_ogtt_75g" in normalized_payload,
            "2h_ogtt_75g": "2h_ogtt_75g" in normalized_payload,
            "random_plasma_glucose": "random_plasma_glucose" in normalized_payload,
            "symptoms": bool(matched_symptoms),
            "risk_factors": bool(matched_risk_factors),
        }

        confidence_status, confidence_reason_bi = self._resolve_confidence_context(
            result=enriched,
            certainty_percent=certainty_percent,
            missing_inputs=missing_inputs,
            matched_symptoms=matched_symptoms,
            matched_risk_factors=matched_risk_factors,
        )

        summary_bi = self._build_result_summary(
            diagnosis=enriched.get("diagnosis", ""),
            certainty_percent=certainty_percent,
            matched_symptoms=matched_symptoms,
            matched_risk_factors=matched_risk_factors,
            missing_inputs=missing_inputs,
            confidence_status=confidence_status,
            suspected_type=enriched.get("suspected_type"),
            normalized_payload=normalized_payload,
        )

        headline_bi = self._build_headline_explanation(
            diagnosis=enriched.get("diagnosis", ""),
            certainty_percent=certainty_percent,
            matched_symptoms=matched_symptoms,
            matched_risk_factors=matched_risk_factors,
            missing_inputs=missing_inputs,
            suspected_type=enriched.get("suspected_type"),
            normalized_payload=normalized_payload,
        )

        recommendation_items = self._build_structured_recommendations(
            result=enriched,
            normalized_payload=normalized_payload,
            completeness=completeness,
            urgent_priority=urgent_priority,
        )
        if recommendation_items:
            enriched["recommendation"] = recommendation_items[0]["text"]

        enriched["certainty_percent"] = certainty_percent
        enriched["confidence_level"] = confidence_level
        enriched["matched_symptoms"] = matched_symptoms
        enriched["matched_risk_factors"] = matched_risk_factors
        enriched["fact_education"] = self._fact_education(matched_symptoms, matched_risk_factors)
        enriched["missing_inputs"] = missing_inputs
        enriched["provided_inputs"] = provided_inputs
        enriched["confidence_status"] = confidence_status
        confidence_trace = (enriched.get("explanation_trace") or {}).get("confidence_calculation") or {}
        enriched["confidence_calibration"] = enriched.get("confidence_calibration") or confidence_trace.get("calibration")
        enriched["confidence_reason"] = confidence_reason_bi["en"]
        enriched["confidence_reason_km"] = confidence_reason_bi["km"]
        enriched["result_summary"] = summary_bi["en"]
        enriched["result_summary_km"] = summary_bi["km"]
        enriched["headline_explanation"] = headline_bi["en"]
        enriched["headline_explanation_km"] = headline_bi["km"]
        enriched["evidence_completeness"] = completeness
        enriched["recommendations"] = recommendation_items
        enriched["differential_diagnoses"] = enriched.get("differential_diagnoses") or []
        enriched["triggered_rules"] = self._enrich_triggered_rules_with_db(enriched.get("triggered_rules") or [])
        enriched["explanation"] = self._build_explanation_payload(enriched, normalized_payload)

        return enriched

    def _build_explanation_payload(self, result: dict, normalized_payload: dict) -> dict:
        triggered_rules = list(result.get("triggered_rules") or [])
        key_labs = {}
        for lab_key in {"fasting_glucose", "fasting_plasma_glucose", "hba1c", "one_hour_ogtt_75g", "2h_ogtt_75g", "random_plasma_glucose", "blood_glucose"}:
            if lab_key in normalized_payload:
                key_labs[lab_key] = normalized_payload[lab_key]

        derived_flags = []
        facts = result.get("facts") or {}
        for flag in {
            "is_obese",
            "classic_hyperglycemia_symptoms",
            "hyperglycemia_present",
            "hypoglycemia_present",
            "high_type2_risk_pattern",
            "urgent_flag",
            "ketosis_signs_present",
            "catabolic_pattern",
            "type1_pattern_evidence",
            "type2_pattern_evidence",
            "mixed_type_features",
        }:
            if facts.get(flag) is True:
                derived_flags.append(flag)

        recommendations = list(result.get("recommendations") or [])

        # Dedupe identical advice (same sentence rendered twice looked broken)
        _seen = set()
        _deduped = []
        for _rec in recommendations:
            _key = " ".join(str(_rec.get("text") if isinstance(_rec, dict) else _rec).lower().split())
            if _key and _key not in _seen:
                _seen.add(_key)
                _deduped.append(_rec)
        recommendations = _deduped

        return {
            "primary_assessment": {
                "diagnosis": result.get("diagnosis"),
                "certainty": result.get("certainty"),
                "certainty_percent": result.get("certainty_percent"),
                "confidence": result.get("confidence_level"),
                "confidence_status": result.get("confidence_status"),
                "confidence_reason": result.get("confidence_reason"),
                "suspected_type": result.get("suspected_type"),
            },
            "triggered_rules": triggered_rules,
            "key_findings": {
                "matched_symptoms": result.get("matched_symptoms") or [],
                "matched_risk_factors": result.get("matched_risk_factors") or [],
                "key_labs": key_labs,
                "derived_flags": sorted(derived_flags),
                "evidence_completeness": result.get("evidence_completeness"),
            },
            "recommendations": recommendations,
        }

    def _enrich_triggered_rules_with_db(self, triggered_rules: list) -> list:
        """Enrich triggered rules with doctor guidance/explanation from the database Rule model."""
        if not triggered_rules:
            return []
        try:
            from app.models import Rule
            from sqlalchemy import func

            rule_codes = {str(r.get("code")).strip().lower() for r in triggered_rules if r.get("code")}
            rule_ids = {r.get("id") for r in triggered_rules if r.get("id") and isinstance(r.get("id"), int) and r.get("id") > 0}
            rule_names = {str(r.get("name")).strip().lower() for r in triggered_rules if r.get("name")}

            query = Rule.query
            filters = []
            if rule_ids:
                filters.append(Rule.id.in_(rule_ids))
            if rule_codes:
                filters.append(func.lower(Rule.code).in_(rule_codes))
            if rule_names:
                filters.append(func.lower(Rule.name).in_(rule_names))

            db_rules = query.filter(db.or_(*filters)).all() if filters else []
            by_id = {r.id: r for r in db_rules}
            by_code = {str(r.code).strip().lower(): r for r in db_rules}
            by_name = {str(r.name).strip().lower(): r for r in db_rules}

            enriched = []
            for r in triggered_rules:
                item = dict(r)
                db_rule = (
                    by_id.get(item.get("id"))
                    or by_code.get(str(item.get("code") or "").strip().lower())
                    or by_name.get(str(item.get("name") or "").strip().lower())
                )
                if db_rule:
                    item["id"] = db_rule.id
                    item["code"] = db_rule.code
                    item["name"] = db_rule.name
                    item["description"] = db_rule.description or item.get("description") or ""
                    explanation = str(db_rule.explanation_text or db_rule.explanation or "").strip()
                    if explanation:
                        item["explanation"] = explanation
                enriched.append(item)
            return enriched
        except Exception:
            return triggered_rules

    def _calculate_evidence_completeness(self, *, normalized_payload: dict, matched_symptoms: list[str], matched_risk_factors: list[str]) -> dict:
        lab_keys = ("fasting_glucose", "fasting_plasma_glucose", "hba1c", "one_hour_ogtt_75g", "2h_ogtt_75g", "random_plasma_glucose")
        available_labs = [key for key in lab_keys if key in normalized_payload]
        unique_available_labs = sorted(set(available_labs))

        lab_score = min(len(unique_available_labs), 3) * 25
        symptom_score = 15 if matched_symptoms else 0
        risk_score = 10 if matched_risk_factors else 0
        score = max(0, min(100, lab_score + symptom_score + risk_score))

        if score >= 70:
            level = "high"
        elif score >= 40:
            level = "medium"
        else:
            level = "low"
        note_bi = bilingual(DT, f"completeness.{level}")

        recommended_lab_keys = ["fasting_glucose", "hba1c", "2h_ogtt_75g", "random_plasma_glucose"]
        missing_recommended_labs = [key for key in recommended_lab_keys if key not in normalized_payload]

        return {
            "score": score,
            "level": level,
            "note": note_bi["en"],
            "note_km": note_bi["km"],
            "available_labs": unique_available_labs,
            "missing_recommended_labs": missing_recommended_labs,
        }

    @staticmethod
    def _resolve_confidence_context(
        *,
        result: dict,
        certainty_percent: int,
        missing_inputs: list[str],
        matched_symptoms: list[str],
        matched_risk_factors: list[str],
    ) -> tuple[str, dict]:
        """Returns (status, {"en": …, "km": …}) from the diagnosis_texts catalog."""
        trace = (result.get("explanation_trace") or {}).get("confidence_calculation") or {}
        conclusion_scores = trace.get("conclusion_scores") or []
        top_conclusion = str(trace.get("top_conclusion") or "").strip()
        calibration = result.get("confidence_calibration") or trace.get("calibration") or {}

        if (conclusion_scores or matched_symptoms or matched_risk_factors) and certainty_percent > 0:
            calibration_status = str(calibration.get("status") or "")
            evidence_count = int(calibration.get("independent_evidence_count") or 0)
            if calibration_status:
                reason = bilingual(
                    DT,
                    f"conf.calibration.{calibration_status}",
                    evidence_count=evidence_count,
                )
            elif conclusion_scores:
                top_supporting_rules = conclusion_scores[0].get("supporting_rules") or []
                support_count = len(top_supporting_rules)
                reason = {
                    lang: text(DT, "conf.reason.rules", lang=lang, support_count=support_count, s="s" if support_count != 1 else "")
                    for lang in SUPPORTED_LANGUAGES
                }
                suffix_key = "conf.reason.linked" if top_conclusion else "conf.reason.period"
                suffix_params = {"top_conclusion": top_conclusion} if top_conclusion else {}
                reason = {
                    lang: reason[lang] + text(DT, suffix_key, lang=lang, **suffix_params)
                    for lang in SUPPORTED_LANGUAGES
                }
            else:
                reason = bilingual(DT, "conf.reason.symptoms", s_count=len(matched_symptoms), r_count=len(matched_risk_factors))

            if missing_inputs:
                missing_str = ", ".join(missing_inputs)
                reason = {
                    lang: reason[lang] + text(DT, "conf.reason.missing_labs", lang=lang, missing_inputs=missing_str)
                    for lang in SUPPORTED_LANGUAGES
                }
            return "calculated", reason

        reasons = []
        if missing_inputs:
            reasons.append(bilingual(DT, "conf.missing_core_labs", missing_inputs=", ".join(missing_inputs)))

        if not matched_symptoms and not matched_risk_factors:
            reasons.append(bilingual(DT, "conf.limited_evidence"))

        fired_rules = result.get("triggered_rules") or []
        has_diagnosis_output = any(
            output.get("type") == "conclusion"
            for rule in fired_rules
            for output in (rule.get("inferred_outputs") or [])
        )
        if fired_rules and not has_diagnosis_output:
            reasons.append(bilingual(DT, "conf.rules_no_conclusion"))
        elif not fired_rules:
            reasons.append(bilingual(DT, "conf.no_rule_matched"))

        if not reasons:
            reasons.append(bilingual(DT, "conf.insufficient_evidence"))

        joined = join_bilingual(reasons) or {}
        reason = {
            lang: text(DT, "conf.insufficient_prefix", lang=lang) + joined.get(lang, "") + text(DT, "conf.reason.period", lang=lang)
            for lang in SUPPORTED_LANGUAGES
        }
        return "insufficient_evidence", reason

    @staticmethod
    def _build_result_summary(
        *,
        diagnosis: str,
        certainty_percent: int,
        matched_symptoms: list[str],
        matched_risk_factors: list[str],
        missing_inputs: list[str],
        confidence_status: str,
        suspected_type,
        normalized_payload: dict,
    ) -> dict:
        """Bilingual summary sentence {"en": …, "km": …} from the diagnosis_texts
        catalog — changes based on the actual evidence and outcome."""
        diag = str(diagnosis or "").lower()
        s_count = len(matched_symptoms)
        r_count = len(matched_risk_factors)
        has_labs = not bool(missing_inputs)
        type_label = ""
        if isinstance(suspected_type, dict):
            type_label = str(suspected_type.get("type") or "")

        risk_part = {
            lang: text(DT, "part.risk_appendix", lang=lang, r_count=r_count) if r_count else ""
            for lang in SUPPORTED_LANGUAGES
        }

        def lab_str(lang: str) -> str:
            names = []
            if "fasting_glucose" in normalized_payload or "fasting_plasma_glucose" in normalized_payload:
                names.append(text(DT, "lab.fasting_glucose", lang=lang))
            if "hba1c" in normalized_payload:
                names.append(text(DT, "lab.hba1c", lang=lang))
            if not names:
                return text(DT, "lab.fallback", lang=lang)
            return text(DT, "join.and", lang=lang).join(names)

        # Emergency / urgent
        if any(normalized_payload.get(k) for k in ("vomiting", "abdominal_pain", "fruity_breath", "deep_rapid_breathing", "confusion")):
            return bilingual(DT, "summary.emergency")

        # Full labs + symptoms → strong assessment
        if has_labs and s_count >= 2 and certainty_percent >= 70:
            return {
                lang: text(
                    DT, "summary.strong_labs", lang=lang,
                    s_count=s_count, lab_str=lab_str(lang), risk_part=risk_part[lang],
                    certainty_percent=certainty_percent,
                )
                for lang in SUPPORTED_LANGUAGES
            }

        # Labs present but low certainty
        if has_labs and certainty_percent < 45:
            return bilingual(DT, "summary.labs_low_certainty")

        # Symptom-only with decent confidence
        if not has_labs and s_count >= 2 and certainty_percent >= 45:
            return {
                lang: text(
                    DT, "summary.symptom_only_ok", lang=lang,
                    s_count=s_count, risk_part=risk_part[lang], certainty_percent=certainty_percent,
                )
                for lang in SUPPORTED_LANGUAGES
            }

        # Symptom-only low confidence
        if not has_labs and s_count >= 1 and certainty_percent < 45:
            return bilingual(DT, "summary.symptom_only_low")

        # Risk factors only
        if s_count == 0 and r_count >= 1 and not has_labs:
            return bilingual(DT, "summary.risk_only")

        # Gestational
        if type_label == "Gestational":
            return bilingual(DT, "summary.gestational")

        # Type 1 pattern
        if type_label == "Type 1":
            return bilingual(DT, "summary.type1")

        # Insufficient evidence
        if confidence_status == "insufficient_evidence":
            return bilingual(DT, "summary.insufficient")

        # Generic fallback with actual numbers
        evidence_str = {}
        for lang in SUPPORTED_LANGUAGES:
            parts = []
            if s_count:
                parts.append(text(DT, "part.symptoms", lang=lang, s_count=s_count))
            if r_count:
                parts.append(text(DT, "part.risk_factors", lang=lang, r_count=r_count))
            if has_labs:
                parts.append(text(DT, "part.laboratory_data", lang=lang))
            evidence_str[lang] = ", ".join(parts) if parts else text(DT, "part.limited_data", lang=lang)
        return {
            lang: text(DT, "summary.generic", lang=lang, evidence_str=evidence_str[lang], certainty_percent=certainty_percent)
            for lang in SUPPORTED_LANGUAGES
        }

    @staticmethod
    def _build_headline_explanation(
        *,
        diagnosis: str,
        certainty_percent: int,
        matched_symptoms: list[str],
        matched_risk_factors: list[str],
        missing_inputs: list[str],
        suspected_type,
        normalized_payload: dict,
    ) -> dict:
        """Short, punchy hero explanation — bilingual {"en": …, "km": …} from the
        diagnosis_texts catalog. Each evidence combination gets a distinct sentence."""
        diag = str(diagnosis or "").lower()
        s_count = len(matched_symptoms)
        r_count = len(matched_risk_factors)
        has_labs = not bool(missing_inputs)
        type_label = ""
        if isinstance(suspected_type, dict):
            type_label = str(suspected_type.get("type") or "")

        # Emergency
        if any(normalized_payload.get(k) for k in ("vomiting", "fruity_breath", "deep_rapid_breathing", "confusion")):
            return bilingual(DT, "headline.emergency")

        # High certainty with labs
        if certainty_percent >= 85 and has_labs:
            return bilingual(DT, "headline.strong_labs")

        # High certainty symptom-only
        if certainty_percent >= 85 and not has_labs:
            return bilingual(DT, "headline.strong_symptoms", s_count=s_count)

        # Likely diabetes with labs
        if certainty_percent >= 70 and has_labs:
            return bilingual(DT, "headline.likely_labs")

        # Likely diabetes symptom-only
        if certainty_percent >= 70 and not has_labs:
            return bilingual(DT, "headline.likely_symptoms", certainty_percent=certainty_percent)

        # Moderate
        if certainty_percent >= 45:
            if has_labs:
                return bilingual(DT, "headline.moderate_labs")
            if s_count >= 2:
                return bilingual(DT, "headline.moderate_symptoms", s_count=s_count)
            return bilingual(DT, "headline.moderate_generic")

        # Low with risk factors
        if r_count >= 1 and s_count == 0:
            return bilingual(DT, "headline.risk_only", r_count=r_count)

        # Low with some symptoms
        if s_count >= 1 and certainty_percent < 45:
            return bilingual(DT, "headline.weak_symptoms")

        # Gestational
        if type_label == "Gestational":
            return bilingual(DT, "headline.gestational")

        # Type 1 pattern
        if type_label == "Type 1":
            return bilingual(DT, "headline.type1")

        # Very low / no evidence
        if certainty_percent <= 15:
            return bilingual(DT, "headline.very_low")

        return bilingual(DT, "headline.generic", certainty_percent=certainty_percent)

    @staticmethod
    def _should_apply_urgent_priority(result: dict, normalized_payload: dict) -> bool:
        facts = result.get("facts") or {}
        if bool(facts.get("urgent_flag")):
            return True
        if bool(facts.get("possible_dka")):
            return True
        if bool(normalized_payload.get("crisis")):
            return True

        fasting = float(normalized_payload.get("fasting_glucose", 0) or 0)
        random_glucose = float(normalized_payload.get("random_plasma_glucose", 0) or 0)
        hba1c = float(normalized_payload.get("hba1c", 0) or 0)
        if fasting >= 250 or random_glucose >= 300 or hba1c >= 10:
            return True
        return False

    def _build_structured_recommendations(
        self,
        *,
        result: dict,
        normalized_payload: dict,
        completeness: dict,
        urgent_priority: bool,
    ) -> list[dict]:
        candidates: list[dict] = []
        seen = set()

        def add(raw_text, urgency: str, source: str, bilingual_text: dict | None = None):
            bi = bilingual_text or rewrite_recommendation_bilingual(str(raw_text or "").strip())
            normalized_text = bi.get("en", "")
            if not normalized_text:
                return
            key = normalized_text.lower()
            if key in seen:
                return
            seen.add(key)
            candidates.append(
                {
                    "text": normalized_text,
                    "text_km": bi.get("km", ""),
                    "urgency": urgency,
                    "source": source,
                }
            )

        if result.get("recommendation"):
            add(str(result["recommendation"]), "routine", "inference")

        for rule in result.get("triggered_rules") or []:
            stage = str(rule.get("stage") or "rule")
            for output in rule.get("inferred_outputs") or []:
                if output.get("type") != "recommendation":
                    continue
                value = output.get("value")
                if not value:
                    continue
                urgency = "urgent" if stage == "triage" else "routine"
                add(str(value), urgency, f"rule:{stage}")

        if urgency := ("urgent" if urgent_priority else None):
            add(None, urgency, "safety", bilingual_text=note_bilingual(NOTE_URGENT_SAFETY_KEY))

        lab_keys = ("fasting_glucose", "fasting_plasma_glucose", "hba1c", "one_hour_ogtt_75g", "2h_ogtt_75g", "random_plasma_glucose")
        has_any_lab = any(key in normalized_payload for key in lab_keys)
        if not has_any_lab:
            # Gentle, non-alarming nudge — symptoms alone already give a signal.
            add(None, "routine", "completeness", bilingual_text=note_bilingual(NOTE_NO_LABS_COMPLETENESS_KEY))

        urgency_rank = {"urgent": 0, "high": 1, "routine": 2}
        candidates.sort(key=lambda item: (urgency_rank.get(item["urgency"], 9), item["text"]))

        if urgent_priority:
            candidates = [item for item in candidates if item["urgency"] in {"urgent", "high"}]

        return candidates[:4]

    def _collect_matched_symptoms(self, normalized_payload: dict) -> list[str]:
        labels = []
        seen = set()

        def add_label(raw):
            text = self._to_readable_label(raw)
            key = text.lower()
            if not text or key in seen:
                return
            seen.add(key)
            labels.append(text)

        for sym_key in (
            "frequent_urination", "polyuria",
            "excessive_thirst", "polydipsia",
            "excessive_hunger", "polyphagia", "increased_appetite",
            "weight_loss", "unexplained_weight_loss",
            "fatigue", "extreme_fatigue", "weakness",
            "blurred_vision", "difficulty_seeing",
            "tingling_hands_feet", "burning_sensation", "numbness",
            "slow_healing", "slow_healing_wounds",
            "acanthosis_nigricans",
            "frequent_infections", "recurrent_uti_yeast",
            "itchy_skin", "bed_wetting"
        ):
            if normalized_payload.get(sym_key):
                add_label(sym_key)

        symptoms = normalized_payload.get("symptoms")
        if isinstance(symptoms, dict):
            for key, value in symptoms.items():
                if self._as_bool(value):
                    add_label(key)
        elif isinstance(symptoms, list):
            for item in symptoms:
                if isinstance(item, str):
                    add_label(item)
                    continue
                if not isinstance(item, dict):
                    continue
                if self._as_bool(item.get("present", True)):
                    add_label(item.get("symptom_name") or item.get("symptom_code") or item.get("name") or item.get("code"))

        return labels

    def _collect_matched_risk_factors(self, normalized_payload: dict) -> list[str]:
        labels = []
        seen = set()

        def add_label(raw):
            text = self._to_readable_label(raw)
            key = text.lower()
            if not text or key in seen:
                return
            seen.add(key)
            labels.append(text)

        risk_factors = normalized_payload.get("risk_factors")
        if isinstance(risk_factors, dict):
            for key, value in risk_factors.items():
                if isinstance(value, bool):
                    if value:
                        add_label(key)
                elif isinstance(value, (int, float)) and float(value) > 0:
                    add_label(key)
                elif isinstance(value, str) and value.strip():
                    add_label(key)
        elif isinstance(risk_factors, list):
            for item in risk_factors:
                if isinstance(item, str):
                    add_label(item)
                    continue
                if not isinstance(item, dict):
                    continue
                value = item.get("value", item.get("present", True))
                if isinstance(value, bool):
                    if value:
                        add_label(item.get("code") or item.get("name") or item.get("risk_factor"))
                elif isinstance(value, (int, float)) and float(value) > 0:
                    add_label(item.get("code") or item.get("name") or item.get("risk_factor"))
                elif isinstance(value, str) and value.strip():
                    add_label(item.get("code") or item.get("name") or item.get("risk_factor"))

        return labels

    @staticmethod
    def _to_readable_label(value) -> str:
        raw = str(value or "").strip()
        if not raw:
            return ""
        return " ".join(part.capitalize() for part in raw.replace("-", "_").split("_") if part)

    @staticmethod
    def _to_percent(value) -> int:
        try:
            numeric = float(value)
        except (TypeError, ValueError):
            numeric = 0.0
        if numeric <= 1:
            numeric *= 100
        return max(0, min(100, round(numeric)))

    @staticmethod
    def _resolve_confidence_level(percent: int) -> dict:
        """Confidence level label + bilingual title/description from the catalog."""
        safe = max(0, min(100, int(percent)))
        if safe >= 85:
            level = "very_high"
        elif safe >= 70:
            level = "high"
        elif safe >= 45:
            level = "moderate"
        else:
            level = "low"
        return {
            "label": level,
            "title": text(DT, f"conf_level.{level}.title", lang="en"),
            "title_km": text(DT, f"conf_level.{level}.title", lang="km"),
            "description": text(DT, f"conf_level.{level}.description", lang="en"),
            "description_km": text(DT, f"conf_level.{level}.description", lang="km"),
        }

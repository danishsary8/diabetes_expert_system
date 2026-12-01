"""Cleaning and validating assessment input for DiagnosisService.

Moved verbatim out of diagnosis_service.py; behaviour is unchanged."""

from __future__ import annotations

import json
import math

from app.errors import ValidationError
from app.utils.i18n import bilingual, join_bilingual

# Bilingual generated-text catalogs ({en, km} entries under app/locales/).
DT = "diagnosis_texts"


class DiagnosisInputMixin:
    """Mixin for DiagnosisService; methods use the service's repositories via self."""

    def _normalize_assessment_payload(self, payload: dict) -> dict:
        fasting_glucose = payload.get("fasting_glucose")
        fasting_plasma_glucose = payload.get("fasting_plasma_glucose")
        hba1c = payload.get("hba1c")
        one_hour_ogtt = payload.get("one_hour_ogtt_75g", payload.get("1h_ogtt_75g", payload.get("ogtt_1h_75g")))
        two_hour_ogtt = payload.get("2h_ogtt_75g", payload.get("two_hour_ogtt_75g", payload.get("ogtt_2h_75g")))
        random_plasma_glucose = payload.get("random_plasma_glucose", payload.get("random_glucose"))
        blood_glucose = payload.get("blood_glucose")

        labs = payload.get("labs") if payload.get("labs") is not None else payload.get("lab_results")
        if fasting_glucose in (None, "") or isinstance(fasting_glucose, bool):
            fasting_glucose = self._extract_numeric_from_labs(labs, keys={"fasting_glucose", "fpg", "fasting_blood_glucose", "glucose_fasting"})
        if fasting_plasma_glucose in (None, "") or isinstance(fasting_plasma_glucose, bool):
            fasting_plasma_glucose = self._extract_numeric_from_labs(
                labs,
                keys={"fasting_plasma_glucose", "fasting_glucose", "fpg", "fasting_blood_glucose", "glucose_fasting"},
            )
        if hba1c in (None, "") or isinstance(hba1c, bool):
            hba1c = self._extract_numeric_from_labs(labs, keys={"hba1c", "a1c", "hba1c_percent"})
        if one_hour_ogtt in (None, "") or isinstance(one_hour_ogtt, bool):
            one_hour_ogtt = self._extract_numeric_from_labs(
                labs,
                keys={"one_hour_ogtt_75g", "1h_ogtt_75g", "ogtt_1h_75g", "one_hour_ogtt"},
            )
        if two_hour_ogtt in (None, "") or isinstance(two_hour_ogtt, bool):
            two_hour_ogtt = self._extract_numeric_from_labs(
                labs,
                keys={"2h_ogtt_75g", "two_hour_ogtt_75g", "ogtt_2h_75g"},
            )
        if random_plasma_glucose in (None, "") or isinstance(random_plasma_glucose, bool):
            random_plasma_glucose = self._extract_numeric_from_labs(
                labs,
                keys={"random_plasma_glucose", "random_glucose"},
            )
        if blood_glucose in (None, "") or isinstance(blood_glucose, bool):
            blood_glucose = self._extract_numeric_from_labs(labs, keys={"blood_glucose", "glucose"})

        normalized = {}
        for key in {
            "frequent_urination",
            "excessive_thirst",
            "polyuria",
            "polydipsia",
            "weight_loss",
            "unexplained_weight_loss",
            "fatigue",
            "blurred_vision",
            "nausea",
            "vomiting",
            "abdominal_pain",
            "sweating",
            "shaking",
            "dizziness",
            "family_history_diabetes",
            "family_history",
            "physical_activity_low",
            "prediabetes_possible",
            "classic_hyperglycemia_symptoms",
            "type2_risk_increased",
            "only_symptoms_available",
            "no_lab_values_available",
            "no_labs_available",
            "crisis",
            "sedentary_lifestyle",
            "slow_healing",
            "tingling_hands_feet",
            "frequent_infections",
            "acanthosis_nigricans",
            "gestational_history",
            "smoking",
            "high_cholesterol",
            "hypertension",
            "obesity",
            "pcos_history",
            "ethnicity_high_risk",
            "currently_pregnant",
            "excessive_hunger",
            "irritability",
            "recurrent_uti_yeast",
            "bed_wetting",
            "fruity_breath",
            "deep_rapid_breathing",
            "dry_mouth",
            "heat_exposure",
            "intense_exercise",
            "new_medication",
            "rapid_onset",
        }:
            if key in payload and payload.get(key) not in (None, ""):
                normalized[key] = self._as_bool(payload.get(key))

        fasting_numeric = self._as_optional_float(
            fasting_glucose,
            field_name="fasting_glucose",
            min_value=40,
            max_value=600,
        )
        if fasting_numeric is not None:
            normalized["fasting_glucose"] = fasting_numeric

        fasting_plasma_numeric = self._as_optional_float(
            fasting_plasma_glucose,
            field_name="fasting_plasma_glucose",
            min_value=40,
            max_value=600,
        )
        if fasting_plasma_numeric is not None:
            normalized["fasting_plasma_glucose"] = fasting_plasma_numeric

        hba1c_numeric = self._as_optional_float(
            hba1c,
            field_name="hba1c",
            min_value=3,
            max_value=20,
        )
        if hba1c_numeric is not None:
            normalized["hba1c"] = hba1c_numeric

        one_hour_ogtt_numeric = self._as_optional_float(
            one_hour_ogtt,
            field_name="one_hour_ogtt_75g",
            min_value=30,
            max_value=1000,
        )
        if one_hour_ogtt_numeric is not None:
            normalized["one_hour_ogtt_75g"] = one_hour_ogtt_numeric

        two_hour_ogtt_numeric = self._as_optional_float(
            two_hour_ogtt,
            field_name="2h_ogtt_75g",
            min_value=30,
            max_value=1000,
        )
        if two_hour_ogtt_numeric is not None:
            normalized["2h_ogtt_75g"] = two_hour_ogtt_numeric

        random_plasma_numeric = self._as_optional_float(
            random_plasma_glucose,
            field_name="random_plasma_glucose",
            min_value=30,
            max_value=1000,
        )
        if random_plasma_numeric is not None:
            normalized["random_plasma_glucose"] = random_plasma_numeric

        blood_glucose_numeric = self._as_optional_float(
            blood_glucose,
            field_name="blood_glucose",
            min_value=20,
            max_value=1000,
        )
        if blood_glucose_numeric is not None:
            normalized["blood_glucose"] = blood_glucose_numeric

        if "age" in payload and payload.get("age") not in (None, ""):
            normalized["age"] = self._as_required_float(payload.get("age"), field_name="age", min_value=0, max_value=120)

        if "bmi" in payload and payload.get("bmi") not in (None, ""):
            normalized["bmi"] = self._as_required_float(payload.get("bmi"), field_name="bmi", min_value=10, max_value=80)

        if "waist_circumference" in payload and payload.get("waist_circumference") not in (None, ""):
            normalized["waist_circumference"] = self._as_required_float(
                payload.get("waist_circumference"),
                field_name="waist_circumference",
                min_value=30,
                max_value=250,
            )

        weight_kg = payload.get("weight_kg", payload.get("weight"))
        height_cm = payload.get("height_cm")
        height_m = payload.get("height_m")
        if height_cm in (None, "") and height_m in (None, "") and payload.get("height") not in (None, ""):
            raw_height = self._as_optional_float(payload.get("height"), field_name="height", min_value=0.8, max_value=260)
            if raw_height is not None:
                if raw_height <= 3:
                    height_m = raw_height
                else:
                    height_cm = raw_height

        if weight_kg not in (None, ""):
            normalized["weight_kg"] = self._as_required_float(
                weight_kg,
                field_name="weight_kg",
                min_value=20,
                max_value=400,
            )
        if height_cm not in (None, ""):
            normalized["height_cm"] = self._as_required_float(
                height_cm,
                field_name="height_cm",
                min_value=80,
                max_value=260,
            )
        if height_m not in (None, ""):
            normalized["height_m"] = self._as_required_float(
                height_m,
                field_name="height_m",
                min_value=0.8,
                max_value=2.6,
            )

        symptoms = self._normalize_symptoms(payload.get("symptoms"))
        labs_normalized = self._normalize_labs(labs)
        risk_factors = self._normalize_risk_factors(payload.get("risk_factors"))

        if symptoms is not None:
            normalized["symptoms"] = symptoms
        if labs_normalized is not None:
            normalized["labs"] = labs_normalized
        if risk_factors is not None:
            normalized["risk_factors"] = risk_factors

        no_labs_explicit = normalized.get("no_labs_available") is True or normalized.get("no_lab_values_available") is True
        has_core_labs = any(
            key in normalized for key in {"fasting_glucose", "fasting_plasma_glucose", "hba1c", "one_hour_ogtt_75g", "2h_ogtt_75g", "random_plasma_glucose", "blood_glucose"}
        )
        has_extra_labs = bool(labs_normalized)
        no_labs_available = bool(no_labs_explicit or not (has_core_labs or has_extra_labs))
        normalized["no_lab_values_available"] = no_labs_available

        symptoms_present = any(
            normalized.get(key) is True
            for key in {
                "frequent_urination",
                "excessive_thirst",
                "fatigue",
                "blurred_vision",
                "weight_loss",
                "nausea",
                "vomiting",
                "abdominal_pain",
                "sweating",
                "shaking",
                "dizziness",
            }
        )
        if not symptoms_present and isinstance(symptoms, dict):
            symptoms_present = any(self._as_bool(value) for value in symptoms.values())
        if not symptoms_present and isinstance(symptoms, list):
            symptoms_present = any(
                (item if isinstance(item, str) else (item.get("present", True) if isinstance(item, dict) else False))
                for item in symptoms
            )

        normalized["only_symptoms_available"] = bool(no_labs_available and symptoms_present)

        return normalized

    def _normalize_symptoms(self, symptoms):
        if symptoms is None:
            return None

        if isinstance(symptoms, dict):
            normalized = {}
            for key, value in symptoms.items():
                normalized[str(key)] = self._as_bool(value)
            return normalized

        if isinstance(symptoms, list):
            normalized = []
            for index, item in enumerate(symptoms, start=1):
                if isinstance(item, str):
                    value = item.strip()
                    if not value:
                        raise ValidationError(f"symptoms[{index}] must not be empty.")
                    normalized.append(value)
                    continue

                if not isinstance(item, dict):
                    raise ValidationError(f"symptoms[{index}] must be an object or string.")

                symptom_code = str(item.get("symptom_code") or item.get("code") or "").strip()
                symptom_name = str(item.get("symptom_name") or item.get("name") or "").strip()
                if not symptom_code and not symptom_name:
                    raise ValidationError(f"symptoms[{index}] requires symptom_code or symptom_name.")

                severity = item.get("severity")
                if severity not in (None, ""):
                    severity = int(self._as_required_float(severity, field_name=f"symptoms[{index}].severity", min_value=1, max_value=10))

                normalized.append(
                    {
                        "symptom_code": symptom_code or symptom_name,
                        "symptom_name": symptom_name or symptom_code,
                        "present": self._as_bool(item.get("present", True)),
                        "severity": severity,
                    }
                )
            return normalized

        raise ValidationError("symptoms must be an object or list.")

    def _normalize_labs(self, labs):
        if labs is None:
            return None

        if isinstance(labs, dict):
            normalized = {}
            for key, value in labs.items():
                normalized[str(key)] = self._as_required_float(value, field_name=f"labs.{key}", min_value=0, max_value=5000)
            return normalized

        if isinstance(labs, list):
            normalized = []
            for index, item in enumerate(labs, start=1):
                if not isinstance(item, dict):
                    raise ValidationError(f"lab_results[{index}] must be an object.")

                test_name = str(item.get("test_name") or item.get("name") or item.get("code") or "").strip()
                if not test_name:
                    raise ValidationError(f"lab_results[{index}] test_name is required.")

                value = item.get("test_value") if "test_value" in item else item.get("value")
                lab_value = self._as_required_float(value, field_name=f"lab_results[{index}].test_value", min_value=0, max_value=5000)

                normalized.append(
                    {
                        "test_name": test_name,
                        "test_value": lab_value,
                    }
                )
            return normalized

        raise ValidationError("labs/lab_results must be an object or list.")

    def _normalize_risk_factors(self, risk_factors):
        if risk_factors is None:
            return None

        if isinstance(risk_factors, dict):
            normalized = {}
            for key, value in risk_factors.items():
                normalized[str(key)] = self._normalize_risk_value(value, key)
            return normalized

        if isinstance(risk_factors, list):
            normalized = []
            for index, item in enumerate(risk_factors, start=1):
                if isinstance(item, str):
                    value = item.strip()
                    if not value:
                        raise ValidationError(f"risk_factors[{index}] must not be empty.")
                    normalized.append(value)
                    continue

                if not isinstance(item, dict):
                    raise ValidationError(f"risk_factors[{index}] must be an object or string.")

                key = item.get("code") or item.get("name") or item.get("risk_factor")
                if not str(key or "").strip():
                    raise ValidationError(f"risk_factors[{index}] requires code/name/risk_factor.")

                normalized.append(
                    {
                        "code": str(key).strip(),
                        "value": self._normalize_risk_value(item.get("value", item.get("present", True)), f"risk_factors[{index}]"),
                    }
                )
            return normalized

        raise ValidationError("risk_factors must be an object or list.")

    def _normalize_risk_value(self, value, field_name: str):
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return float(value)
        if isinstance(value, str):
            normalized = value.strip()
            if len(normalized) > 120:
                raise ValidationError(f"{field_name} is too long.")
            lower = normalized.lower()
            if lower in {"true", "false", "yes", "no", "1", "0", "on", "off", "y", "n"}:
                return self._as_bool(normalized)
            try:
                return float(normalized)
            except ValueError:
                return normalized
        raise ValidationError(f"{field_name} has unsupported value type.")

    def _extract_questionnaire_answers(self, payload: dict) -> dict | None:
        raw_answers = payload.get("questionnaire_answers")
        if raw_answers in (None, ""):
            return None

        if not isinstance(raw_answers, dict):
            raise ValidationError("questionnaire_answers must be an object.")

        answers_json = self._sanitize_json_like(raw_answers, field_name="questionnaire_answers")
        if answers_json is None:
            return None

        return {
            "version": str(payload.get("questionnaire_version") or "qcm_v1"),
            "answers": answers_json,
        }

    def _sanitize_json_like(self, value, *, field_name: str, depth: int = 0):
        if depth > 6:
            raise ValidationError(f"{field_name} is too deeply nested.")

        if value is None:
            return None
        if isinstance(value, bool):
            return value
        if isinstance(value, (int, float)):
            return value
        if isinstance(value, str):
            normalized = value.strip()
            if len(normalized) > 300:
                raise ValidationError(f"{field_name} contains an item that is too long.")
            return normalized
        if isinstance(value, list):
            if len(value) > 200:
                raise ValidationError(f"{field_name} contains too many items.")
            return [self._sanitize_json_like(item, field_name=f"{field_name}[]", depth=depth + 1) for item in value]
        if isinstance(value, dict):
            if len(value) > 200:
                raise ValidationError(f"{field_name} contains too many keys.")
            normalized = {}
            for key, item in value.items():
                key_value = str(key).strip()
                if not key_value:
                    raise ValidationError(f"{field_name} contains an empty key.")
                if len(key_value) > 120:
                    raise ValidationError(f"{field_name} contains a key that is too long.")
                normalized[key_value] = self._sanitize_json_like(
                    item,
                    field_name=f"{field_name}.{key_value}",
                    depth=depth + 1,
                )
            return normalized

        raise ValidationError(f"{field_name} contains an unsupported value type.")

    @staticmethod
    def _extract_numeric_from_labs(labs, *, keys: set[str]):
        if isinstance(labs, dict):
            for key, value in labs.items():
                if str(key).strip().lower() in keys:
                    return value

        if isinstance(labs, list):
            for item in labs:
                if not isinstance(item, dict):
                    continue
                test_name = str(item.get("test_name") or item.get("name") or item.get("code") or "").strip().lower()
                if test_name in keys:
                    return item.get("test_value") if "test_value" in item else item.get("value")

        return None

    @staticmethod
    def _derive_urgency(normalized_payload: dict, result: dict) -> tuple[bool, dict | None]:
        """Collect urgency reasons as bilingual {en, km} fragments from the
        diagnosis_texts catalog and join them per language."""
        reasons = []

        fasting_glucose = float(normalized_payload.get("fasting_glucose", 0) or 0)
        random_plasma_glucose = float(normalized_payload.get("random_plasma_glucose", 0) or 0)
        hba1c = float(normalized_payload.get("hba1c", 0) or 0)
        certainty = float(result.get("certainty", 0) or 0)
        diagnosis = str(result.get("diagnosis") or "")

        if fasting_glucose >= 250:
            reasons.append(bilingual(DT, "urgency.critical_fasting"))
        if random_plasma_glucose >= 300:
            reasons.append(bilingual(DT, "urgency.critical_random"))
        if hba1c >= 10:
            reasons.append(bilingual(DT, "urgency.very_high_hba1c"))
        if bool(normalized_payload.get("crisis")):
            reasons.append(bilingual(DT, "urgency.acute_crisis"))
        if bool(normalized_payload.get("vomiting")) and bool(normalized_payload.get("abdominal_pain")):
            reasons.append(bilingual(DT, "urgency.metabolic_complication"))
        if diagnosis == "Likely Diabetes" and certainty >= 0.9:
            reasons.append(bilingual(DT, "urgency.high_certainty_diabetes"))
        suspected_type = str((result.get("suspected_type") or {}).get("type") or "") if isinstance(result.get("suspected_type"), dict) else ""
        if suspected_type == "Type 1":
            reasons.append(bilingual(DT, "urgency.type1_pattern"))
        if suspected_type == "Gestational":
            reasons.append(bilingual(DT, "urgency.gestational_criteria"))
        if bool((result.get("facts") or {}).get("ketosis_signs_present")):
            reasons.append(bilingual(DT, "urgency.ketosis_signs"))
        if bool((result.get("facts") or {}).get("urgent_flag")):
            reasons.append(bilingual(DT, "urgency.rule_asserted"))

        if not reasons:
            return False, None

        return True, join_bilingual(reasons)

    def _resolve_assessment_mode(self, mode, normalized_payload: dict | None = None) -> str:
        normalized = str(mode or "").strip().lower()
        if normalized in self.ALLOWED_ASSESSMENT_MODES:
            return normalized

        payload = normalized_payload or {}
        has_labs = any(key in payload for key in ("fasting_glucose", "fasting_plasma_glucose", "hba1c", "one_hour_ogtt_75g", "2h_ogtt_75g", "random_plasma_glucose", "blood_glucose"))
        return "diagnostic" if has_labs else "screening"

    def _build_assessment_answer_records(self, payload: dict) -> list[dict]:
        entries = []
        excluded_keys = {"patient_id"}

        for key, value in (payload or {}).items():
            if key in excluded_keys:
                continue
            self._flatten_answer_entries(prefix=str(key), value=value, out=entries)

        answer_records = []
        seen = set()
        for path, value in entries:
            question_code = self._normalize_question_code(path)
            if not question_code or question_code in seen:
                continue
            seen.add(question_code)
            answer_records.append(
                {
                    "question_code": question_code,
                    "answer_value": self._serialize_answer_value(value),
                    "answer_type": self._resolve_answer_type(value),
                }
            )
        return answer_records

    def _flatten_answer_entries(self, *, prefix: str, value, out: list[tuple[str, object]], depth: int = 0):
        if depth > 8:
            return
        if isinstance(value, dict):
            for key, item in value.items():
                child = f"{prefix}.{key}"
                self._flatten_answer_entries(prefix=child, value=item, out=out, depth=depth + 1)
            return
        if isinstance(value, list):
            for index, item in enumerate(value):
                child = f"{prefix}[{index}]"
                self._flatten_answer_entries(prefix=child, value=item, out=out, depth=depth + 1)
            return
        out.append((prefix, value))

    @staticmethod
    def _normalize_question_code(path: str) -> str:
        normalized = str(path or "").strip().lower()
        normalized = normalized.replace(" ", "_")
        if len(normalized) > 120:
            normalized = normalized[:120]
        return normalized

    @staticmethod
    def _resolve_answer_type(value) -> str:
        if value is None:
            return "null"
        if isinstance(value, bool):
            return "boolean"
        if isinstance(value, (int, float)):
            return "number"
        if isinstance(value, (dict, list)):
            return "json"
        return "text"

    @staticmethod
    def _serialize_answer_value(value):
        if value is None:
            return None
        if isinstance(value, bool):
            return "true" if value else "false"
        if isinstance(value, (int, float)):
            return str(value)
        if isinstance(value, (dict, list)):
            return json.dumps(value, ensure_ascii=True)
        return str(value)

    @staticmethod
    def _as_required_float(value, *, field_name: str, min_value: float | None = None, max_value: float | None = None) -> float:
        if value in (None, "") or isinstance(value, bool):
            raise ValidationError(f"{field_name} is required.")
        try:
            numeric = float(value)
        except (TypeError, ValueError) as exc:
            raise ValidationError(f"{field_name} must be a valid number.") from exc

        if not math.isfinite(numeric):
            raise ValidationError(f"{field_name} must be a finite number.")
        if min_value is not None and numeric < min_value:
            raise ValidationError(f"{field_name} must be >= {min_value}.")
        if max_value is not None and numeric > max_value:
            raise ValidationError(f"{field_name} must be <= {max_value}.")

        return numeric

    @staticmethod
    def _as_optional_float(value, *, field_name: str, min_value: float | None = None, max_value: float | None = None) -> float | None:
        if value in (None, "") or isinstance(value, bool):
            return None
        try:
            numeric = float(value)
        except (TypeError, ValueError) as exc:
            raise ValidationError(f"{field_name} must be a valid number.") from exc

        if not math.isfinite(numeric):
            raise ValidationError(f"{field_name} must be a finite number.")
        if min_value is not None and numeric < min_value:
            raise ValidationError(f"{field_name} must be >= {min_value}.")
        if max_value is not None and numeric > max_value:
            raise ValidationError(f"{field_name} must be <= {max_value}.")

        return numeric

    @staticmethod
    def _as_bool(value) -> bool:
        if isinstance(value, bool):
            return value
        if isinstance(value, str):
            return value.strip().lower() in {"1", "true", "yes", "y", "on"}
        return bool(value)

    @staticmethod
    def _as_optional_int(value, field_name: str) -> int | None:
        if value in (None, "") or isinstance(value, bool):
            return None
        try:
            return int(value)
        except (TypeError, ValueError) as exc:
            raise ValidationError(f"{field_name} must be an integer.") from exc

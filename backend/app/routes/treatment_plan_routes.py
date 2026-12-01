from flask import Blueprint, g, request

from app.dependencies import get_treatment_plan_service
from app.utils.api_response import success_response
from app.utils.auth import require_auth

treatment_plan_bp = Blueprint("treatment_plans", __name__)

# Clinicians (patient.view) see every plan; patients (patient.view_own) see
# only their own. Writing needs patient.manage.
READ = ["patient.view", "patient.view_own"]


@treatment_plan_bp.get("")
@require_auth(permissions=READ, permission_mode="any")
def list_treatment_plans():
    return success_response(data=get_treatment_plan_service().list_plans(g.current_user))


@treatment_plan_bp.get("/mine")
@require_auth(permissions=["patient.view_own"])
def get_my_treatment_plan():
    return success_response(data=get_treatment_plan_service().get_mine(g.current_user))


@treatment_plan_bp.get("/<int:plan_id>")
@require_auth(permissions=READ, permission_mode="any")
def get_treatment_plan(plan_id: int):
    return success_response(data=get_treatment_plan_service().get_plan(plan_id, g.current_user))


@treatment_plan_bp.post("")
@require_auth(permissions=["patient.manage"])
def create_treatment_plan():
    payload = request.get_json(silent=True) or {}
    plan = get_treatment_plan_service().create_plan(payload, g.current_user)
    return success_response(data=plan, message="Treatment plan created.", status_code=201)


@treatment_plan_bp.patch("/<int:plan_id>")
@require_auth(permissions=["patient.manage"])
def update_treatment_plan(plan_id: int):
    payload = request.get_json(silent=True) or {}
    plan = get_treatment_plan_service().update_plan(plan_id, payload, g.current_user)
    return success_response(data=plan, message="Treatment plan updated.")

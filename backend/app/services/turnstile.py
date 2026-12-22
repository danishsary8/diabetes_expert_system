"""Verify Cloudflare Turnstile before creating an authenticated session."""

import requests
from flask import current_app

from app.errors import ApiError

SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify"


def unavailable():
    return ApiError(503, "turnstile_unavailable", "Verification unavailable. Please try again.")


def verify_turnstile(token):
    secret = current_app.config.get("TURNSTILE_SECRET_KEY")
    if not secret:
        return
    if not isinstance(token, str) or not token.strip() or len(token) > 2048:
        raise ApiError(400, "turnstile_required", "Please complete verification.")

    try:
        response = requests.post(
            SITEVERIFY,
            data={"secret": secret, "response": token},
            timeout=(3, 5),
            allow_redirects=False,
        )
        if response.status_code != 200:
            raise unavailable()
        result = response.json()
    except (requests.RequestException, ValueError):
        raise unavailable() from None

    if not isinstance(result, dict) or not isinstance(result.get("success"), bool):
        raise unavailable()
    errors = result.get("error-codes", [])
    if not isinstance(errors, list):
        raise unavailable()
    if any(
        code in ("invalid-input-secret", "missing-input-secret", "internal-error")
        for code in errors
    ):
        raise unavailable()
    if (
        not result["success"]
        or result.get("action") != "auth"
        or result.get("hostname") not in current_app.config["TURNSTILE_HOSTNAMES"]
    ):
        raise ApiError(403, "turnstile_invalid", "Verification failed or expired. Please try again.")

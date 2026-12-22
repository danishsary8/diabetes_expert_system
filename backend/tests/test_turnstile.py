from unittest.mock import patch

import pytest
import requests

HOST = "diabetes-expert-system-chi.vercel.app"
VALID = {"success": True, "hostname": HOST, "action": "auth"}
LOGIN = {"email": "patient@example.com", "password": "patient123"}


@pytest.fixture
def protected(app, client):
    app.config.update(TURNSTILE_SECRET_KEY="unit-test-secret", TURNSTILE_HOSTNAMES=[HOST])
    return client


def test_requires_token_before_any_authentication(protected):
    with patch("requests.post") as post, patch("app.routes.auth_routes.get_auth_service") as auth:
        for path in ("login", "register", "google"):
            for token in (None, "x" * 2049, ["not-a-string"]):
                res = protected.post("/api/auth/" + path, json={**LOGIN, "turnstile_token": token})
                assert res.status_code == 400
                assert res.json["error"]["code"] == "turnstile_required"
        post.assert_not_called()
        auth.assert_not_called()


def test_login_verifies_once_and_rejects_replay(protected):
    body = {**LOGIN, "turnstile_token": "test-token"}
    with patch("requests.post") as post:
        post.return_value.status_code = 200
        post.return_value.json.side_effect = [VALID, {"success": False, "error-codes": ["timeout-or-duplicate"]}]
        res = protected.post("/api/auth/login", json=body)
        assert res.status_code == 200 and res.json["data"]["access_token"]
        assert post.call_args.args[0] == "https://challenges.cloudflare.com/turnstile/v0/siteverify"
        assert post.call_args.kwargs["data"] == {"secret": "unit-test-secret", "response": "test-token"}
        assert post.call_args.kwargs["timeout"]
        assert post.call_args.kwargs["allow_redirects"] is False
        assert protected.post("/api/auth/login", json=body).status_code == 403


def test_wrong_origin_action_or_provider_failure_never_authenticates(protected):
    with patch("requests.post") as post, patch("app.routes.auth_routes.get_auth_service") as auth:
        for result, status in [
            ({**VALID, "hostname": "other.example.org"}, 403),
            ({**VALID, "action": "other"}, 403),
            ({"success": "false"}, 503),
            ({"success": False, "error-codes": 42}, 503),
            (None, 503),
            (ValueError(), 503),
            (requests.Timeout(), 503),
        ]:
            post.return_value.status_code = 200
            post.return_value.json.side_effect = [result]
            res = protected.post("/api/auth/login", json={**LOGIN, "turnstile_token": "test-token"})
            assert res.status_code == status
            assert "unit-test-secret" not in res.get_data(as_text=True)
        auth.assert_not_called()


def test_google_and_registration_consume_the_token(protected):
    with patch("requests.post") as post, patch("app.routes.auth_routes.get_auth_service") as auth:
        post.return_value.status_code = 200
        post.return_value.json.return_value = VALID
        auth.return_value.login_with_google.return_value = {}
        auth.return_value.register.return_value = {}
        for path, body in [("google", {"credential": "google-token"}), ("register", LOGIN)]:
            res = protected.post("/api/auth/" + path, json={**body, "turnstile_token": "test-token"})
            assert res.status_code in (200, 201)
        auth.return_value.login_with_google.assert_called_once_with("google-token")
        auth.return_value.register.assert_called_once_with(LOGIN)
        assert post.call_count == 2


def test_provider_redirect_or_timeout_blocks_login(protected):
    with patch("requests.post") as post, patch("app.routes.auth_routes.get_auth_service") as auth:
        post.return_value.status_code = 307
        post.return_value.json.return_value = VALID
        body = {**LOGIN, "turnstile_token": "test-token"}
        assert protected.post("/api/auth/login", json=body).status_code == 503
        post.side_effect = requests.Timeout()
        assert protected.post("/api/auth/login", json=body).status_code == 503
        auth.assert_not_called()

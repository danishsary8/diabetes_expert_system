# Turnstile for login

Use Cloudflare Managed Turnstile above the primary submit button, inside the existing bilingual auth cards. Include Google and registration because they also issue sessions. Keep refresh and logout independent.

1. Reproduce missing verification in Flask endpoint tests and a login form test. Cover missing, expired, replayed and malformed tokens, host/action mismatch and provider failure.
2. In the Flask auth routes, verify a short-lived token with Siteverify after rate limiting, before authentication. Send only the token and server secret. Require an exact allowed hostname and the auth action. Remove the token before forwarding the registration payload.
3. In the React auth forms, render the Cloudflare widget using a public site key. Gate both buttons and keyboard submission. Invalidate the token on expiry or failure and obtain a new one after unsuccessful login. Provide a retry path for blocked scripts.
4. Run auth tests, frontend tests, locale parity and build. Exercise a local browser with simulated Cloudflare responses. Preserve existing behavior until the operator configures keys.
5. Document setup, activation order and rollback. Never place a secret in Vite or source control.

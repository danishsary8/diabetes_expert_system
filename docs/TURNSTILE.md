# Cloudflare Turnstile setup

1. Open [Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile). Add a **Managed** widget for `diabetes-expert-system-chi.vercel.app` without a scheme or path. Use a dedicated widget for this app. No DNS transfer is needed.
2. In Vercel project settings, set **Production** environment variable `VITE_TURNSTILE_SITE_KEY` to the public **site key**. Redeploy the frontend containing this change. Check that the widget appears on Login and Sign Up. Managed mode sometimes verifies visitors automatically.
3. In the Render API service's Environment settings, set `TURNSTILE_SECRET_KEY` to the **secret key**, then save and deploy the updated backend. Keep this key in Render only. The default allowed hostname is the production Vercel hostname above. For custom domains, configure the same hostnames in Cloudflare and `TURNSTILE_HOSTNAMES` on Render, separated by commas.

**Verify enforcement.** Open a private window. Confirm the login button stays disabled until verification succeeds. A wrong password must trigger fresh verification. Test a normal sign-in. An empty request should now return HTTP 400 with code `turnstile_required`:

```sh
curl -i https://diabetes-expert-api.onrender.com/api/auth/login \
  -H 'Content-Type: application/json' -d '{}'
```

The backend enforces verification only when the secret is set. A visible widget alone gives no server protection. Existing clients, preview deployments, direct API login tools and other websites using that backend must also obtain a fresh token for password login, Google authentication and registration. Use separate development credentials and a separate backend for preview/testing. Token refresh and logout do not require a challenge.

The browser sends `turnstile_token` in the JSON body. Flask sends just the secret and the token to Cloudflare over HTTPS and checks success, the exact hostname and action `auth`. Each token is valid for up to five minutes and can be used once. Never log tokens or commit credentials. Allow HTTPS to `challenges.cloudflare.com` for browser scripts, frames and backend verification. If rolling back, remove the Render secret first, then remove the Vercel site key and redeploy both services.

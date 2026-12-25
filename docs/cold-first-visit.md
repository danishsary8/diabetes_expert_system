# Cold first visit

The public route is a React Router SPA served from Vite's static output on Vercel. The browser reads the language and login state locally. An anonymous visit to `/` needs no Flask, Axios or PostgreSQL response. The title and button still follow the original animation in `frontend/src/pages/LandingPage.jsx`.

## Changes in priority order

| Priority | Implementation | Cold visit impact |
| --- | --- | --- |
| 1 | `frontend/vite.config.js` startupCopy, `src/lib/i18n.js` translate, `src/contexts/LanguageContext.jsx` LanguageProvider | Building the two small landing and error namespaces into the entry removes the wait for the full UI catalog and the Khmer database text map. |
| 2 | `frontend/src/app/router.jsx` AppRouter and AuthenticatedRoutes, `src/App.jsx` App, `src/components/auth/GoogleAuthButton.jsx` | Shipping the hero in the entry and loading legal pages, signed-in layout, assistant and Google OAuth on demand removes an extra route round trip and unnecessary UI downloads. |
| 3 | `frontend/index.html` and `frontend/src/main.jsx` | The HTML shell and logo preload give immediate feedback while the remote font sheet loads asynchronously. The shared app CSS stays blocking to avoid unstyled controls. |
| 4 | `frontend/src/main.jsx` prepareRoute and preconnectApi | Starting login, registration or dashboard modules alongside translations overlaps work and hints the configured HTTPS API origin on supported browsers. |
| 5 | `vercel.json` and `frontend/vercel.json` | The public root gets a 60-second edge TTL and 30-second stale window, with browser revalidation. Only hashed JS and CSS get one-year immutable caching. Missing assets bypass the SPA fallback to prevent caching HTML as JS. |

## Local evidence

Fresh Chromium contexts against local production builds with external HTTPS blocked. Counts include scripts requested by the time the title finished typing. Gzip figures sum each file compressed separately at level 6. They exclude CSS, images and third-party resources.

| Language | Baseline scripts | Updated scripts | Baseline JS bytes | Updated JS bytes | Estimated gzip bytes before → after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Khmer (default) | 8 | 2 | 1,284,377 | 367,028 | 341,200 → 114,696 |
| English | 7 | 2 | 920,154 | 367,028 | 288,174 → 114,696 |

## API and deployment boundaries

- Keep authenticated endpoints outside shared caches. The patient dashboard already issues independent requests in `frontend/src/pages/dashboard/PatientDashboardPage.jsx`. The latest result uses `view=dashboard&limit=1` and `backend/app/services/diagnosis_service.py` returns at most one result. No N+1 query occurs on the public landing path.
- Gunicorn runs four workers with two threads each in `backend/Dockerfile`. The SQLAlchemy limits in `backend/app/config.py` allow up to 4 × (5 + 10) connections per replica, opened on demand. Check the PostgreSQL pooler's budget, replica count and concurrent jobs before changing them. For a dedicated deployment with only two request threads per worker and at least 12 available connections per replica, a staging trial can use `DB_POOL_SIZE=2` and `DB_MAX_OVERFLOW=1`. Monitor checkout timeouts and p95 query latency. No production pool settings were changed.
- Keep the API in the database region and use an always-on replica if measured wake time dominates login. Preserve the existing startup checks, refresh handling and timeouts. Vercel negotiates static Brotli or gzip automatically. No extra compression dependency is required.

## Release checks

Run from the repository root.

```sh
(cd frontend && npm run check:locales && npm test && npm run build)
git diff --check origin/main...HEAD
```

On the deployed candidate, set SITE to the HTTPS frontend origin and run twice from the same region.

```sh
curl -fsS -D - -o /dev/null -w 'TTFB %{time_starttransfer}s\n' -H 'Accept-Encoding: br, gzip' "${SITE%/}/"
```

Inspect Content-Encoding and x-vercel-cache. A first request in a region can still miss. Compare median TTFB, FCP, LCP and CLS over five empty-cache mobile runs per build with the same location and throttling. Check real web fonts, Google sign-in, both languages, deep links, patient and staff dashboards, and stale chunk recovery. Revert this commit and redeploy the previous build if a regression appears.

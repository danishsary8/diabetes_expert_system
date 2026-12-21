# Patient dashboard incident review

## Evidence and limits

- The signed-in landing page navigates after a 600 ms fade. A patient with a completed profile sees the dashboard. Its full-page skeleton waits for the latest assessment. Profile and notifications load separately.
- Before this patch, each Axios attempt, including a refresh or retry, could have its own timeout. A local Chromium run with an injected 503 after 18 seconds and a delayed retry still showed placeholders at 30.9 seconds. It rendered at 35.8 seconds. These delays were simulated.
- UptimeRobot reported a North American HEAD /health 503 incident starting December 19 at 13:16 GMT+7 (06:16 UTC). This predates the December 21 database health probe in commit 508a4e8. Check which revision Render served at the time. Earlier code returned configuration metadata without querying the users table.
- A later browser GET reported PostgreSQL, no fallback and status ok in about one second. This is a point-in-time observation. Render logged 401 responses for notifications and token refresh during the earlier visit. No database exception was reported. Neither the historical 503 nor the 401s identify the latency of that specific assessment request.

## Read-only checks in Render

1. Confirm the service, active commit, health check path, instance type and start command. Match the frontend production API base to the intended Render service. Compare Events with the incident start, monitor samples and visit timestamps in UTC. Look for sleep/wake, failed deploys, restarts, out-of-memory events and worker timeouts.
2. Match HEAD and GET /health by timestamp, region and request ID. Compare response headers and GET body with application access logs. Current Flask routes check the users table for both methods. HEAD has no response body. A 503 with a database readiness warning points to a failed query. A missing application log warrants checking edge routing and worker availability, taking log retention and access-log settings into account.
3. Trace GET /api/diagnosis/mine?view=dashboard&limit=1 separately from /api/patients/mine, /api/notifications, /api/auth/me and POST /api/auth/refresh. Compare browser timing with Flask duration logs for slow requests. A rejected refresh requires a fresh sign-in. Check token expiry, revocation, rotation and whether SECRET_KEY is stable across workers and deploys. Never copy keys, authorization headers or patient data into logs.
4. If database failures correlate, check Supabase availability and connection usage, pooler mode and port, TLS, migrations and pool limits across all workers. Look for pool checkout timeouts, startup connection failures or waits on the startup advisory lock. Avoid changing production settings until evidence identifies the failure.
5. Compare a first visit after idle with an immediate repeat. Free Render workers can take 50 seconds or more to resume. Frontend recovery cannot remove hosting startup time. If timings confirm this and the latency target requires it, review an always-on instance and its cost.

## Review before release

Use a non-production test account and a local or staging database. Verify an ordinary load, a delayed response, a transient 503, an expired session and a rejected refresh. Confirm the wait notice at four seconds, successful late completion, manual retry and the 75-second overall limit. No assessment failure should appear as empty medical history. Never run the destructive PostgreSQL test fixture against a shared database.

## Local verification

Chromium ran against a local Vite production build and Flask with SQLite. The demo login used a completed-profile flag supplied by the browser test. Measurements start at the Get Started click and include navigation and rendering. These are individual reproductions, not production performance estimates.

| Scenario | Result |
| --- | --- |
| Normal summary | Dashboard visible at 1.76 s |
| Summary held for 52 s | Wait notice seen at 6.81 s, dashboard at 54.29 s without a retry |
| 503 after 18 s, then 16 s of added delay | Wait notice seen at 8.65 s, dashboard at 40.44 s after one automatic retry |
| Rejected tokens on direct dashboard entry | Auth and notifications returned 401, one refresh returned 401, session cleared and login opened |

The four-second notice timer starts when the summary effect mounts. Browser scheduling and navigation can delay its appearance. The 75-second deadline and rejection of obsolete responses were checked with simulated timers. A recovery prompt does not speed up a sleeping worker.

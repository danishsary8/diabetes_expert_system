# Backend uptime monitoring

Create an **HTTP(s)** monitor in UptimeRobot. Use the actual public backend origin from the hosted frontend’s API configuration, with `/api/health` as the path. For an API base ending in `/api`, append only `/health`.

- Use a GET request without credentials. The endpoint returns HTTP 200 when Flask can query the users table and HTTP 503 when the database check fails.
- Configure an alert contact and interval in UptimeRobot. A sleeping host can time out while it starts. Treat timeout alerts as reachability signals and compare them with the host’s logs.
- The response includes the active database type and whether fallback is active. A status-only monitor can see 200 when fallback is enabled and healthy. For production, configure the backend to require PostgreSQL and keep fallback disabled after checking the service’s intended settings.
- Verify the hosted endpoint returns JSON and `Cache-Control: no-store`. When production is expected to use PostgreSQL, verify `data.database` is `postgresql` and `data.database_fallback_active` is false.

Use the backend URL directly. A frontend page returning HTTP 200 can still be unable to reach its API. This monitor checks service readiness. Authenticated screening and care-plan flows need their own smoke checks.

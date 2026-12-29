# Bug hunt report

## Ready to Merge

Branch `bughunt/verified-app-fixes` targets `main`. Six fixes are in separate commits. The last integration check used `b34b869`, including the concurrent patient dashboard update. No conflicts were detected. Merge manually after review.

- Backend passed all 243 pytest tests on temporary SQLite databases. Python compilation and dependency checks passed.
- Frontend passed 92 tests in 17 files, English and Khmer parity, and the production build.
- PostgreSQL smoke checks passed through the Vite proxy with fallback off. Both account ID formats worked. A future date received HTTP 400 and the stored birth date stayed unchanged.
- Chromium covered public, patient, clinician and admin routes at 390px. At 1440px it confirmed patient denial on the admin route, form validation wiring and the correct admin ID result. Only synthetic accounts in the private local demo database were used.
- The repository has no configured typecheck command. Focused mypy passed for the patient service. Standalone mypy on the user repository and TypeScript checkJs on changed frontend modules still report baseline diagnostics. No new diagnostics were observed in those comparisons.

## Bugs Found & Fixed

| Severity | Location | Root cause and verification |
| --- | --- | --- |
| High | `frontend/src/contexts/AuthContext.jsx` | Slow profile reads could overwrite a new account, completed onboarding or local edits. Version checks discard obsolete results. Three controlled response tests cover state and cached identity. |
| High | `frontend/src/pages/TreatmentPlanCreatePage.jsx` | A button outside the form bypassed required fields. Native form submission blocks an empty protocol and sends a valid plan once for the selected patient. |
| Medium | `frontend/src/lib/datetime.js`, `TreatmentPlanCreatePage.jsx`, `CarePathHubComponents.jsx` | UTC day boundaries backdated defaults and retained expired appointments until 07:00 in Cambodia. Tests cover both sides of local midnight at New Year. |
| Medium | `backend/app/services/patient_service.py` | Patient and clinician workflows parsed future dates of birth without checking them. Tests cover rejection, record preservation, today, prior formats and clearing the date. |
| Medium | `frontend/src/pages/AdminPage.jsx` | Unfiltered requests could finish after a search and replace its results. Cancelled requests now leave active results alone. Reversed responses were tested, and live search and clearing worked twice. |
| Medium | `backend/app/repositories/user_repository.py` | Account search ignored IDs. Exact ID lookup now supports bare and displayed IDs. Tests also cover email, status filtering and oversized numeric input. |

## Needs My Decision / Unfixed

- **Admin list scope.** In `AdminPage.jsx`, “View all users” navigates to the current /users page, which shows six rows and requests only the first 20. Decide whether this should expand in place or open a paginated directory. No new navigation or bulk data fetch was introduced.
- **Static checks.** Decide whether to adopt project-wide settings for SQLAlchemy typing, Axios request metadata, JSX props and Vite globals before enforcing static checks in CI. The standalone checks are not clean.
- **Warnings.** Vite flags chunks above 500 kB and React Router emits future-flag notices. Review bundle splitting and router migration separately. Hosted deployment, third-party login and clinical rule accuracy were outside local verification.

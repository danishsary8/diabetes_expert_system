# Bug hunt checkpoints

- Started from clean origin/main at 4c0d5aa on bughunt/verified-app-fixes. Local PostgreSQL demo uses a private socket. The API returned healthy PostgreSQL through Vite with fallback off.
- Started pytest on temporary SQLite, Vitest, locale parity and the frontend build. No typecheck script, tsconfig or Python type checker configuration found. Use a focused standalone checker where possible.
- Reproduced two stale profile writes with controlled responses. Both new tests failed on the original AuthProvider. A late startup response replaced the signed-in user and reverted profile completion after a newer refresh.
- Fixed stale profile writes using a version counter shared by startup, explicit reads and user changes. Reviewed the diff including functional setters and cleanup. All 88 frontend tests, locale checks and build passed. Focused TypeScript checkJs reported the same pre-existing Axios _accountId diagnostic before and after.
- Reproduced blank protocol publication. With a patient selected and the required name cleared, clicking Save & Publish invoked createTreatmentPlan once.
- Associated the publish button with its form. Checked the diff and verified empty input is blocked and valid input submits once for the selected patient. All 89 frontend tests, locales and build passed. Focused checkJs matched baseline (_accountId and Vite's __STARTUP_COPY__).

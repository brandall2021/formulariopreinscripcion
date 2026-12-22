# Task 6 report

## Changed files

- `frontend/src/app/admin/convocatorias/admin-convocatorias.service.ts`
- `frontend/src/app/admin/convocatorias/convocatorias.component.ts`
- `frontend/src/app/admin/convocatorias/convocatorias.component.spec.ts`
- `frontend/src/app/admin/convocatorias/bloque-editor.component.ts`
- `frontend/src/app/admin/convocatorias/bloque-editor.component.spec.ts`
- `frontend/src/app/admin/layout/admin-layout.component.ts`
- `frontend/src/app/app.routes.ts`

## Commits

- `6717fbd` — `feat: add convocatoria and block administration`

## Verification

- `cd frontend && npm install` — passed (`up to date`, 586 packages audited).
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless` — Angular test bundle compiled, but Karma could not launch Chrome: `/usr/bin/google-chrome: not found`.
- `npm run build` — passed; application bundle generated successfully.

## Concerns

Browser-based frontend assertions could not run because the configured Chrome binary is unavailable in this environment. The service uses the backend contracts from Task 3; schedule deletion uses `HttpClient` because `ApiService` does not currently expose a delete helper.

## Round 1 fixes

- Replaced the create-only convocatoria form with typed create/edit/date workflows, activation/deactivation confirmation, refreshes, and API error messages.
- Added filtered block listing, block editing, active state and initial quota handling.
- Added subject add/edit/remove UI with weekday, strict `HH:MM`, duplicate and range validation.
- Added schedule POST/PATCH/DELETE calls using the exact Task 3 routes.
- Added positive integer quota submission with a stable idempotency key, occupancy refresh, and in-session increment history; removed the nonexistent quota-history GET call.
- `npm run build` — passed; bundle compilation completed successfully.
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless` — bundle compilation completed, then failed because `/usr/bin/google-chrome` was not found.
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless --include='src/app/admin/convocatorias/*.spec.ts'` — targeted bundle compilation completed, then failed for the same missing Chrome binary.

## Round 2 fixes

- Existing-block edits now POST new schedules and PATCH persisted schedules, with all validation completed before either operation.
- Quota submissions create one key per submission; failed retries retain the key, while a successful submission starts the next attempt with a new key.
- Invalid weekday, strict `HH:MM`, time range, and duplicate-subject edits are rejected before API calls and revert local state.
- Added a dedicated `/admin/bloques` route and admin navigation link.
- Block load and quota refresh use `GET /admin/bloques/{id}/ocupacion`; persisted increment totals come from `incrementos`, because Task 3 exposes no quota-history GET route.
- `npm run build` — passed (`Application bundle generation complete`).
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless` — failed after test bundle compilation because `/usr/bin/google-chrome` was not found.
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless --include='src/app/admin/convocatorias/*.spec.ts'` — failed after targeted bundle compilation because `/usr/bin/google-chrome` was not found.

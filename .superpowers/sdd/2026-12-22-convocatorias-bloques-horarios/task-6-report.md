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

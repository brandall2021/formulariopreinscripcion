# Task 5 report — Angular student block selection

## Changed files

- `frontend/src/app/portal/solicitud.service.ts`
- `frontend/src/app/portal/datos-personales/datos-personales.component.ts`
- `frontend/src/app/portal/datos-personales/datos-personales.component.spec.ts`
- `frontend/src/app/portal/seguimiento/seguimiento.component.ts`
- `frontend/src/app/portal/seguimiento/seguimiento.component.spec.ts`

## Commits

- `836d905f487c30cc45fc6e6d937bfca1a811814c` — `feat: let students choose an available block`

## Verification

- `cd frontend && npm install` — completed; 585 packages installed. npm reported 21 existing audit vulnerabilities.
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless` — bundle compilation succeeded, but Karma could not launch Chrome because `/usr/bin/google-chrome` is unavailable.
- `npm run build` — passed; Angular application bundle generated successfully.

## Concerns

Browser-based frontend tests could not execute in this environment because the configured Chrome binary target is missing. The build/type-check phase passed.

## Round 1 fixes verification

- `cd frontend && npm run build` — passed; Angular application bundle generated successfully.
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless --include='src/app/portal/datos-personales/datos-personales.component.spec.ts' --include='src/app/portal/seguimiento/seguimiento.component.spec.ts'` — test bundles compiled successfully, then Karma failed twice because `/tmp/opencode/chrome-headless-nosandbox` could not execute `/usr/bin/google-chrome` (not installed).

Round 1 adds existing-draft loading/replacement, confirmed/non-draft protection, explicit 404 active-convocation messaging, block-only selection payload coverage, and tracking response-shape coverage.

## Round 2 fixes verification

- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless --include='src/app/portal/datos-personales/datos-personales.component.spec.ts' --include='src/app/portal/seguimiento/seguimiento.component.spec.ts'` — test bundles compiled successfully; Karma then failed twice because `/tmp/opencode/chrome-headless-nosandbox` could not execute `/usr/bin/google-chrome` (not installed).
- `cd frontend && npm run build` — passed; Angular application bundle generated successfully.

Round 2 ensures the local-storage draft GET completes before submit, preserves its block while initializing the career, uses `selectBlock` for replacement, resets loading for protected confirmed requests, and covers payload/error/navigation/state recovery cases.

## Round 3 fixes verification

- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless --include='src/app/portal/datos-personales/datos-personales.component.spec.ts' --include='src/app/portal/seguimiento/seguimiento.component.spec.ts'` — focused test bundles compiled successfully; Karma failed twice because `/tmp/opencode/chrome-headless-nosandbox` could not execute `/usr/bin/google-chrome` (not installed).
- `cd frontend && npm run build` — passed; Angular application bundle generated successfully.

Round 3 keeps submission blocked after a non-authenticated existing-request GET failure, provides retry/error recovery, preserves session-expiry handling, and verifies replacement navigation plus auth/validation messages.

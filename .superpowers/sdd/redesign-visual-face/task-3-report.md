# Task 3 report

## Implemented

- Added the standalone, keyboard-accessible three-step `ProgressStepperComponent`.
- Integrated progress navigation, shared page headers, and responsive form presentation into the three student portal screens.
- Kept draft-only navigation to personal data and preserved the existing solicitation/document/confirmation service behavior and confirmed-request lock.
- Added loading/error feedback presentation to the tracking screen.

## Verification

- `npm run build` passes.
- `git diff --check` passes.
- The requested Karma suite compiles but cannot launch because `/usr/bin/google-chrome` is unavailable in the environment.

## Concern

Browser-based specs require a Chrome/Chromium binary to execute.

## Round 1 fixes

- Documents navigation is now disabled until `contextoCarga()` returns a BORRADOR; pending/confirmed/error states cannot navigate to editable data and expose a status message.
- Draft personal fields are restored and edited drafts are submitted through the existing `POST /solicitudes` contract before block selection. The response now includes the existing student fields needed for restoration, and draft updates preserve all submitted values.
- Removed the explicit Enter/Space handlers from the stepper; native button activation remains keyboard accessible.
- Added portal coverage for gating, draft restoration/update, native stepper activation, and the existing confirmation endpoint/version payload.

## Round 1 verification

- Angular production build passes.
- Karma bundles/compiles the affected specs, but execution is blocked because `/usr/bin/google-chrome` is unavailable.
- Backend `compileall` passes. The full backend suite remains blocked by two pre-existing broker fixture errors (`172 passed, 89 errors`).
- Solicitation regression tests pass independently: `backend/tests/test_solicitudes.py` (`10 passed`).

## Round 2 fixes

- `SolicitudOut.fecha_nacimiento` now uses `date | None`, allowing FastAPI/Pydantic to serialize SQLAlchemy dates as ISO JSON without changing the API meaning.
- Added a backend GET-draft regression test and retained frontend draft restoration coverage for the ISO birth-date value.

## Round 2 verification

- Focused backend regression passes: `1 passed`.
- Frontend production build passes and the portal spec bundle compiles; Karma execution is unavailable because `/usr/bin/google-chrome` is missing.

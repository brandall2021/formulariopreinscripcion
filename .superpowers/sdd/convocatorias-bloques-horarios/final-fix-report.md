# Final review fixes

## Files changed

- `backend/app/catalogos/academic_schemas.py`
- `backend/app/catalogos/academic_service.py`
- `backend/app/catalogos/admin_router.py`
- `backend/app/catalogos/models.py`
- `backend/app/catalogos/router.py`
- `backend/app/infra/migrations/versions/0011_single_active_convocatoria.py`
- `backend/app/solicitudes/router.py`
- `backend/app/solicitudes/service.py`
- `backend/tests/test_api_authz.py`
- `backend/tests/test_convocatorias_bloques.py`
- `backend/tests/test_solicitudes.py`

## Implemented

- Block capacity reductions now use explicit occupied states and return `409` when effective capacity would fall below occupied requests.
- Public convocatoria/block reads require an active convocatoria with valid, currently open boundaries; malformed dates are treated as closed.
- Added protected, typed `GET /admin/bloques/{item_id}/alumnos`.
- Removed `convocatoria_id` from student request input, rejected extra/tampered fields, and resolved the active open convocatoria server-side including duplicate handling.
- Added typed convocatoria date inputs, opening/closing ordering validation, and ISO serialization for the legacy text columns.
- Block creation and career reassignment reject inactive careers.
- Added a partial unique index so the database also enforces one active convocatoria.

## Verification

- `cd backend && .venv/bin/pytest -q` — **258 passed**, 1290 existing deprecation warnings.
- `cd backend && .venv/bin/pytest tests/test_convocatorias_bloques.py tests/test_solicitudes.py tests/test_api_authz.py -q` — **36 passed**.
- `cd backend && .venv/bin/python -m compileall -q app` — passed.
- `cd frontend && npm run build` — passed.
- `cd frontend && npm test -- --watch=false --browsers=ChromeHeadless` — could not run browser tests: no ChromeHeadless binary is installed and `CHROME_BIN` is unset. Angular test bundle compilation completed.

## Concerns

- The new unique partial index assumes existing production data does not already contain multiple active convocatorias; such data must be reconciled before applying migration `0011`.
- Existing project deprecation warnings remain; no new warning category was introduced by these fixes.

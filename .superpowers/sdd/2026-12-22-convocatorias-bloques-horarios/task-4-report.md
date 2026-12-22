# Task 4 report

## Changed files

- `backend/app/solicitudes/schemas.py`
- `backend/app/solicitudes/router.py`
- `backend/app/solicitudes/service.py`
- `backend/app/solicitudes/pdf.py`
- `backend/app/consulta/router.py`
- `backend/app/auditorias/router.py`
- `backend/app/reportes/router.py`
- `backend/tests/test_solicitudes.py`

Implemented active/open convocatoria resolution, draft block selection/replacement,
career and block validation, atomic locked capacity checks during confirmation, and
block/schedule data in request-facing responses and exports.

## Commits

- `77fcdf2e7b5cdf2a13e8c86df571c430487244fb` — `feat: assign student requests to academic blocks`

## Tests

- `cd backend && .venv/bin/pytest tests/test_solicitudes.py tests/test_constancia.py tests/test_consulta.py -q`
  — `23 passed, 146 warnings in 3.04s`
- `cd backend && .venv/bin/pytest -q`
  — `163 passed, 535 warnings, 85 errors in 37.85s`

## Concerns

The initial full-suite run exposed a missing
`bloques_materias_horarios` table (`psycopg.errors.UndefinedTable`).

## Round 1 fixes

Added block/schedule fields to confirmation and request response contracts,
rendered every schedule in constancias, expanded report and audit-detail
responses, registered academic metadata in test setup, and added a constancia
contract test. The fixture restores the academic schema after migration tests
without destructive database operations.

Exact verification:

- `cd backend && .venv/bin/pytest tests/test_solicitudes.py tests/test_constancia.py tests/test_consulta.py -q`
  — `24 passed, 147 warnings in 2.77s`
- `cd backend && .venv/bin/pytest -q`
  — `249 passed, 1243 warnings in 28.95s`

The prior missing-table concern is resolved; the full suite has no errors.

## Round 2 fixes

All request reads now serialize the block name and complete subject schedules:
`GET /solicitudes/mia`, `GET /solicitudes/{id}`, draft block selection, draft
creation, and confirmation. Added explicit JSON contract coverage for these
responses.

Exact verification:

- `cd backend && .venv/bin/pytest tests/test_solicitudes.py tests/test_constancia.py tests/test_consulta.py -q`
  — `25 passed, 158 warnings in 8.94s`
- `cd backend && .venv/bin/pytest -q`
  — `250 passed, 1254 warnings in 34.51s`

Concerns: no test errors; only existing deprecation warnings remain.

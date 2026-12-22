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

The full suite cannot initialize its shared PostgreSQL test fixture because the
database lacks the prerequisite `bloques_materias_horarios` table
(`psycopg.errors.UndefinedTable`); the focused Task 4 suite passes.

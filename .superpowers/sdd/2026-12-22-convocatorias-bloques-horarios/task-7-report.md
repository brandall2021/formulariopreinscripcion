# Task 7 report

## Changed files

- `backend/app/auditorias/router.py`
- `backend/app/auditorias/legajo.py`
- `backend/app/reportes/router.py`
- `backend/app/solicitudes/service.py`
- `backend/app/catalogos/seed.py`
- `backend/tests/test_catalogos.py`
- `frontend/src/app/auditoria/auditoria.service.ts`
- `frontend/src/app/auditoria/detalle/detalle.component.ts`
- `frontend/src/app/auditoria/exportaciones/exportaciones.component.ts`
- `README.md`
- `docs/OPERACION_PRODUCCION.md`

## Commits

- `31d5024 feat: show academic block data across operations`
- (this report)

## Verification

- `.venv/bin/pytest -q` — **251 passed**, 1260 warnings, 45.38s.
- `npm run build` — **passed**, Angular bundle generated successfully.
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless` — **blocked**: `/usr/bin/google-chrome` is unavailable in the environment.
- `git diff --check` — passed.

## Concerns

- Frontend browser tests could not run because ChromeHeadless is unavailable; compilation/build succeeded.
- Existing backend deprecation warnings remain (FastAPI lifecycle, datetime UTC, test client).

## Round 1 verification

- `.venv/bin/pytest -q` — **252 passed**, 1280 warnings, 33.49s.
- `npm run build` — **passed**, Angular bundle generated successfully.
- `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless` — **blocked**: `/usr/bin/google-chrome` is unavailable (`exec: /usr/bin/google-chrome: not found`).
- `git diff --check` — passed.

Round 1 adds report quota/capacity metrics using the shared capacity formula,
deterministic seed actor/increments, and regression coverage for seed, report,
legajo, audit detail, export rendering, and frontend data mapping.

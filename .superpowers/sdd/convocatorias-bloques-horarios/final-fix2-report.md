# Final fix wave 2 report

## Changes

- Student creation resolves the active/open convocatoria only on the server, before creating student data; the public payload cannot select or override it.
- Convocatoria dates are normalized to the existing `VARCHAR(10)` ISO representation on create/update, including partial updates, while malformed legacy values remain closed to public filtering. Opening and closing boundaries are inclusive and `opening <= closing` is enforced.
- Migration `0011` deterministically retains the highest-id active convocatoria and deactivates older active rows before creating the unique active index.
- Tests cover HTTP creation/tampering, date create/update and boundaries, and migration reconciliation.

## Verification

- `.venv/bin/pytest -q tests/test_solicitudes.py tests/test_convocatorias_bloques.py tests/test_api_authz.py tests/test_migraciones.py` — **44 passed**, 181 warnings.
- `.venv/bin/pytest -q` — **261 passed**, 1300 warnings.
- `npm run build` (from `frontend/`) — **passed**, Angular production bundle generated successfully.
- `git diff --check` — **passed**.

# Task 7 report — student-visible history

## Implemented

- Added a stable public timeline projection combining request creation, data
  and block changes, document uploads, observations, corrections, decisions,
  and notifications.
- Kept the public projection limited to safe labels, dates, actors and
  correction/observation motives; internal audit snapshots, notes, actor IDs,
  IPs and tokens are not returned.
- Added typed validation for the consultation history response and preserved
  the existing ownership checks on authenticated request history.
- Added accessible timeline loading, empty and error states while preserving
  status, document and constancia actions.
- Added regression coverage for typed ordering and hidden fields, plus the
  empty timeline state.

## Verification

- `backend/.venv/bin/pytest -q backend/tests/test_consulta.py backend/tests/test_solicitudes.py`
  — 17 passed.
- `npm run build` — passed.
- Focused Karma execution could not launch because ChromeHeadless is not
  installed (`No binary for ChromeHeadless browser`).
- Full backend suite is blocked by the repository's async fixture/plugin setup:
  `test_admin_users.py::test_solo_admin_puede_listar_y_crear_usuarios`
  requests async fixture `client` without a compatible plugin.

## Round 1 fixes

- Draft student data updates now append a same-state history record that is
  projected as a public `CAMBIO_DATOS` event; administrative alumno audit rows
  are also projected without exposing snapshots or internal notes.
- Added `backend/tests/test_historial.py` covering typed authenticated history,
  cross-student isolation, every required public event category, ordering and
  hidden fields.
- Expanded seguimiento specs for loading, history error, chronological/event
  rendering, empty history and preserved download actions.
- Added a shared typed `HistorialEventoPublico` response model to both history
  endpoints and removed redundant serialization conditionals.

Round 1 verification:

- `backend/.venv/bin/pytest -q backend/tests/test_historial.py backend/tests/test_consulta.py backend/tests/test_solicitudes.py`
  — 20 passed.
- `npm run build` — passed.
- Focused Karma build completed, but execution remains blocked by missing
  ChromeHeadless.
- A fresh full backend run completed with `2 failed, 103 passed, 126 errors`;
  the errors are the repository's existing async fixture/plugin and shared
  database setup failures outside Task 7 (the first error requests async
  fixture `client` without a compatible plugin).

## Round 2 fixes

- Public decision/status history now suppresses `HistorialEstado.motivo`;
  administrative/auditor history retains the original motive.
- Transfer reasons and document observation messages remain public only
  through their explicitly projected event fields.
- Added a regression test proving an internal rejection/administrative motive
  is absent from the public timeline.

Round 2 verification:

- `backend/.venv/bin/pytest -q backend/tests/test_historial.py backend/tests/test_consulta.py backend/tests/test_solicitudes.py`
  — 21 passed.
- `npm run build` — passed.

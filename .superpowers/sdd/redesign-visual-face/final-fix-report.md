# Final visual redesign review fixes

## Changes

- Added visible `(obligatorio)` text to required public, student, login, and
  administration fields without changing validators, bindings, or form layout.
- Bound retry feedback in convocatorias, bloque-editor, plantillas, and
  auditoría/exportaciones to their real initial-load/reload methods.
- Replaced the administration gold focus outline with the shared
  `var(--focus)` token.
- Added regression coverage for representative required labels and the
  convocatorias retry call.

## Verification

- `npm run build`: **passed**.
- `npm test -- --watch=false --browsers=ChromeHeadless`: **not executed in a
  browser**. Angular test bundles compiled, then Karma exited 1 because no
  ChromeHeadless binary is installed (`No binary for ChromeHeadless browser on
  your platform`; `CHROME_BIN` is unset).
- `pytest -q` from `backend/`: the system Python run was blocked before
  collection with `ModuleNotFoundError: No module named 'sqlalchemy'` (exit 4).
- `backend/.venv/bin/pytest -q`: **not a full pass** — 173 passed, 89 errors,
  882 warnings, exit 1. The errors are fixture/setup failures from the
  installed `pytest-asyncio` configuration (including “requested an async
  fixture 'client', with no plugin or hook that handled it” and
  `pytest_asyncio.plugin` setup assertions). The broker-specific tests
  `test_api_fallo_broker_marca_reintentable_y_no_expone_error` and
  `test_api_error_broker_no_reabre_operacion_que_worker_ya_tomo` are among the
  setup errors; they did not reach broker assertions.
- The backend full-suite result is therefore **not a pass**. The 173 passing
  tests are the available focused/non-async coverage; no broker behavior is
  claimed.
- `git diff --check`: **passed**.

## Limitations

Browser interaction, computed focus contrast, frontend focused test execution,
and backend async/broker integration behavior remain limited by the missing
Chrome binary and the installed pytest-asyncio fixture configuration.

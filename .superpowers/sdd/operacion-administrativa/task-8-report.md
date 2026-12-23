# Task 8 — final regression and deployment verification

Date: 2026-12-23  
Worktree: `feat/convocatorias-bloques` (final review fix wave)

## Automated checks

| Check | Result |
| --- | --- |
| `backend/.venv/bin/pytest -q` | **Blocked by test-runner configuration:** 207 passed, 97 setup errors. The errors are `pytest-asyncio` strict-mode failures for the existing async `client` fixture (`requested an async fixture 'client', with no plugin or hook...`). No application assertion failed after updating the stale history expectation below. |
| `backend/.venv/bin/pytest -q --asyncio-mode=auto` | **PASS — 304 passed**, 1571 warnings, 50.33s before final review additions; focused reruns also pass |
| Focused administrative/report/history/notification tests | **PASS — 52 passed**, 257 warnings, 4.69s |
| `backend/.venv/bin/pytest -q backend/tests/test_migraciones.py` | **PASS — 7 passed**, 2 warnings, 34.56s |
| `backend/.venv/bin/pytest -q backend/tests/test_constancia.py` | **PASS — 12 passed**, 74 warnings, 3.14s |
| `npm install` | **PASS**; 586 packages audited, 21 reported vulnerabilities (1 low, 12 moderate, 5 high, 3 critical). |
| `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless` | **Blocked by environment:** wrapper points to `/usr/bin/google-chrome`, which is not installed; ChromeHeadless could not start. |
| `npm run build` | **PASS**; Angular production bundle generated successfully after the final review UI additions. |
| `npx ng test --watch=false --browsers=ChromeHeadless` | **Blocked by environment:** Chrome is not installed and `CHROME_BIN` is unset. |
| `git diff --check` | **PASS** |

## Behavioral verification

The focused API tests and full suite in asyncio auto mode cover:

- atomic draft/confirmed block transfers, validation, capacity release, last-slot concurrency, and transfer audit;
- admin/auditor read boundaries and student mutation denial;
- dashboard and export filters, stable ordering, subjects/schedules/quotas and dates;
- audit actor/motive/old/new snapshots with secret rejection;
- notification idempotency, retry behavior, and post-commit failure handling;
- durable pending transfer notifications created before commit, with enqueue failure regression coverage;
- administrative transition/document-audit operation records with safe old/new snapshots;
- filtered student/block-transfer screens, role guards, date validation, and notification status labels.
- student-owned public history, redaction, and chronological timeline;
- migration upgrade/downgrade against the disposable PostgreSQL test database.

## Verification fix

`backend/tests/test_constancia.py::test_historial_devuelve_eventos_ordenados` still asserted the pre-feature two-event history. The public history contract now includes creation and document-upload events, so the test was updated to assert the complete ordered timeline. This is test/documentation-only; no application behavior was changed.

## Environment limitations and concerns

- The required plain `pytest -q` command cannot collect async tests under the repository's current `pytest-asyncio` strict-mode configuration. Running the same suite with `--asyncio-mode=auto` passes all 304 tests.
- The provided Chrome wrapper is unusable because `/usr/bin/google-chrome` is absent; browser tests could not be executed.
- `npm install` reports existing dependency vulnerabilities; no dependency upgrade was made during verification.

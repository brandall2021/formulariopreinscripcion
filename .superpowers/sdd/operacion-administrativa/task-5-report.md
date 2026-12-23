# Task 5 report — administrative action audit

## Delivered

- Added a safe append-only `registrar_auditoria` helper and integrated audit
  events for block transfer, quota increases, student mutations, and
  convocatoria/block mutations.
- Extended the typed paginated audit endpoint with entity, action, actor and
  date filters, deterministic newest-first ordering, and admin/auditor
  authorization.
- Added the responsive accessible Angular audit table with filter controls,
  pagination, loading, empty and error states, navigation and route guards.
- Added backend and component coverage for audit persistence and rendering.

## Verification

- Focused backend tests: `9 passed`.
- Frontend build: passed.
- Frontend Karma suite: not runnable in this environment because ChromeHeadless
  has no installed browser binary (`CHROME_BIN` is unset).
- Full backend suite: existing pytest-asyncio setup errors caused 97 setup
  errors; focused administrative tests pass.

## Round 1 review fixes

- Audited all existing catalog mutation routes: convocatorias (including
  activation/deactivation), materias, bloques, schedules, quota increments,
  and student mutations. No requirement/document-requirement mutation route
  exists in the current backend; requirements are read-only plus startup seed.
- Audit values now use JSON snapshots of non-secret fields and preserve old/new
  values. Audit validation rejects passwords, secrets, API keys, bearer
  tokens and authorization values.
- Mutation and audit writes use one transaction; added rollback and secret
  rejection tests.
- Added table caption, scoped headers, explicit filter labels and DOM tests
  covering loading, empty, error, filters, pagination and event rendering.
- Round 1 focused backend tests: `16 passed`.
- Round 1 full backend suite: `195 passed, 97 setup errors` from the existing
  pytest-asyncio environment.
- Frontend build passes; Karma remains unavailable because ChromeHeadless has
  no installed browser binary.

## Round 2 review fixes

- Moved quota `flush()` and audit creation inside the `IntegrityError`
  recovery block.
- Concurrent duplicate idempotency keys now rollback, retrieve the committed
  quota row, and return it instead of leaking a 500; audit creation remains in
  the same transaction as the first insert.
- Regression verification: administrative/quota tests `17 passed`.

# Task 3 report — filtered exports

Implemented shared filtered administrative export data and CSV/XLSX/PDF
renderers. Exports support convocatoria, carrera, bloque, estado and date
filters, include student/request/catalog/block/subject/schedule/document/quota
and request-date fields, and sort schedules by weekday and start time.

The auditor listing now uses the same filtered projection and has XLSX/PDF
counterparts. Existing legajo ZIP behavior and response filename/permission
contracts were preserved.

Verification:

- Focused report and audit tests: 24 passed.

## Round 1

PDF output now contains every shared export column. XLSX relationships are
valid package relationships, and structural XML tests cover the package.
Auditor CSV delegates to the shared renderer; the duplicate unreachable
implementation was removed. Filtered export data uses six bounded bulk
queries (requests, blocks, schedules, documents, occupancy and increments)
instead of per-row related-data queries; a query-count regression test covers
this bound. Auditor format, filename and permission tests were expanded.

Verification for this round:

- Focused report and audit tests: 25 passed.
- The previous full-suite run had 184 passed and 96 unrelated async-fixture
  setup errors from the repository's pytest-asyncio configuration. The round
  1 rerun had 184 passed and 97 such setup errors (the added audit test is
  included in the focused passing run).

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
- Full backend test suite run before commit.

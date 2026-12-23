# Operación administrativa, cupos y comunicación Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add administrative student/block operations, filtered exports, dashboards, action audit, email notifications, and student-visible history without changing enrollment or permission rules.

**Architecture:** Reuse `Solicitud.bloque_id`, the existing capacity service, notification idempotency, and history timeline. Add a transactional block-transfer service and an append-only administrative audit model; expose typed FastAPI endpoints and Angular screens using existing admin/shared visual patterns.

**Tech Stack:** FastAPI, SQLAlchemy, Alembic, PostgreSQL, Celery/Redis, Angular 20, TypeScript, Jasmine/Karma, existing CSV/PDF/ZIP exporters.

**Spec:** `docs/superpowers/specs/2026-12-23-operacion-administrativa-design.md`

## Global Constraints

- Permit block changes for `BORRADOR` and confirmed requests (`RECIBIDA` or later), except rejected/deleted requests.
- Validate same convocatoria/carrera, active target block, available capacity, and a different target block.
- Perform transfer atomically and preserve previous/new block, reason, actor and timestamp.
- Keep `capacidad efectiva = cupo inicial + incrementos acumulados`.
- Keep `cupo disponible = capacidad efectiva - solicitudes ocupadas`.
- Exports must include student, request, convocatoria, career, block, subjects, schedules, document state, quotas and relevant dates.
- Students only see their own public history; never expose internal notes, tokens, IPs or other students.
- Email notifications are idempotent; notification failure does not roll back the primary operation.
- Preserve existing routes, roles, ownership, API behavior and document workflows.

---

## File Map

- Create `backend/app/admin_ops/models.py`: block-transfer/audit records.
- Create `backend/app/admin_ops/service.py`: atomic transfer, audit event and filtered queries.
- Create `backend/app/admin_ops/schemas.py`: typed filters, transfer, audit, dashboard, history and export DTOs.
- Create `backend/app/admin_ops/router.py`: protected admin operations.
- Create `backend/app/infra/migrations/versions/0012_admin_operations.py`: tables/indexes.
- Modify `backend/app/main.py`: register admin operations router.
- Modify `backend/app/auditorias/router.py`, `backend/app/reportes/router.py`: filters, exports and audit projection.
- Modify `backend/app/notificaciones/events.py`, `service.py`, `templates.py`: block-transfer and operational notifications.
- Modify `backend/app/historial/service.py` and `consulta/router.py`: public history events.
- Create/modify backend tests for each task.
- Create `frontend/src/app/admin/operaciones/admin-operations.service.ts`: typed admin API client.
- Create `frontend/src/app/admin/operaciones/alumnos-operaciones.component.ts`: filtered student/request operations.
- Create `frontend/src/app/admin/operaciones/cambio-bloque.component.ts`: transfer form.
- Create `frontend/src/app/admin/operaciones/dashboard-operativo.component.ts`: metrics dashboard.
- Create `frontend/src/app/admin/operaciones/auditoria-acciones.component.ts`: action audit.
- Modify existing admin/audit/export components and student tracking component.

---

### Task 1: Data model, audit records and atomic block transfer

**Files:**
- Create: `backend/app/admin_ops/models.py`
- Create: `backend/app/admin_ops/service.py`
- Create: `backend/app/admin_ops/schemas.py`
- Create: `backend/app/infra/migrations/versions/0012_admin_operations.py`
- Modify: `backend/app/main.py`
- Test: `backend/tests/test_admin_operations.py`, `backend/tests/test_migraciones.py`

**Interfaces:**

```python
transferir_bloque(
    db: Session,
    solicitud_id: int,
    bloque_nuevo_id: int,
    motivo: str,
    actor_usuario_id: int,
) -> Solicitud
```

The service locks the request and target block, validates state/career/
convocatoria/capacity, updates `bloque_id`, writes transfer and audit records,
and commits atomically.

- [ ] Write failing tests for draft/confirmed transfer, rejected transfer,
  wrong career/convocation, full target, same target, missing reason,
  concurrency, cupo release, audit fields and migration upgrade/downgrade.
- [ ] Run focused tests and verify failure.
- [ ] Implement models, migration, service and router registration.
- [ ] Use explicit occupied workflow states from `solicitudes/state.py`.
- [ ] Run focused tests and full backend tests.
- [ ] Commit `feat: add atomic administrative block transfers`.

### Task 2: Admin operation API and student/request filters

**Files:**
- Create: `backend/app/admin_ops/router.py`
- Modify: `backend/app/main.py`, `backend/app/alumnos/router.py`
- Test: `backend/tests/test_admin_operations.py`, `backend/tests/test_alumnos_admin.py`, `backend/tests/test_api_authz.py`

**Interfaces:**

- `GET /admin/operaciones/alumnos` with `q`, `convocatoria_id`, `carrera_id`,
  `bloque_id`, `estado`, `desde`, `hasta`, `page`, `page_size`.
- `POST /admin/operaciones/solicitudes/{id}/bloque`.
- `GET /admin/bloques/{id}/alumnos`.
- `GET /admin/operaciones/auditoria`.

- [ ] Add failing tests for every filter, pagination, admin/auditor access,
  student denial, response totals and transfer payload.
- [ ] Implement typed query schemas and authorization using existing guards.
- [ ] Return stable ordering and avoid exposing secrets.
- [ ] Run focused and full backend tests.
- [ ] Commit `feat: add filtered student operations API`.

### Task 3: Filtered exports with blocks, schedules and quotas

**Files:**
- Modify: `backend/app/auditorias/router.py`, `backend/app/reportes/router.py`
- Create/modify: exporter helpers used by CSV/XLSX/PDF/ZIP
- Test: `backend/tests/test_reportes.py`, `backend/tests/test_auditorias.py`

- [ ] Write failing tests asserting filters and columns for student, request,
  block, subject, weekday/time, document status, initial/effective/occupied/
  available quota and dates.
- [ ] Implement one shared filtered query and stable weekday/start-time ordering.
- [ ] Preserve existing legajo PDF/ZIP behavior and file permissions.
- [ ] Run report/audit tests and full backend suite.
- [ ] Commit `feat: extend filtered administrative exports`.

### Task 4: Operational dashboard

**Files:**
- Modify: `backend/app/reportes/router.py`
- Create: `frontend/src/app/admin/operaciones/dashboard-operativo.component.ts`
- Create: `frontend/src/app/admin/operaciones/admin-operations.service.ts`
- Modify: `frontend/src/app/admin/layout/admin-layout.component.ts`, `frontend/src/app/app.routes.ts`
- Test: `backend/tests/test_reportes.py`, new dashboard spec

- [ ] Write failing API/UI tests for totals, status counts, careers, block
  occupancy, pending/observed documents, daily confirmations and recent
  changes with all four filters.
- [ ] Implement typed dashboard response using existing capacity/status formulas.
- [ ] Add protected `/admin/operaciones/dashboard` route and grouped navigation.
- [ ] Render loading/empty/error states and filter controls without changing
  existing admin routes.
- [ ] Run frontend build/tests and backend tests.
- [ ] Commit `feat: add operational dashboard`.

### Task 5: Action audit API and administration view

**Files:**
- Create: `frontend/src/app/admin/operaciones/auditoria-acciones.component.ts`
- Modify: `backend/app/admin_ops/router.py`, admin layout/routes
- Test: `backend/tests/test_admin_operations.py`, new component spec

- [ ] Write failing tests for audit event creation on transfer, quota, student,
  block/convocatoria and requirement mutations; verify actor/motive/old/new.
- [ ] Implement paginated admin/auditor audit query with role filtering.
- [ ] Add accessible table with entity/action/actor/date/motive and filters.
- [ ] Ensure IP is optional and tokens/secrets never persist.
- [ ] Run focused/full tests and build.
- [ ] Commit `feat: add administrative action audit`.

### Task 6: Operational email notifications

**Files:**
- Modify: `backend/app/notificaciones/events.py`
- Modify: `backend/app/notificaciones/service.py`
- Modify: `backend/app/notificaciones/templates.py`
- Modify: worker task registration
- Test: `backend/tests/test_notificaciones.py`, `backend/tests/test_admin_operations.py`

- [ ] Write failing tests for created, received, observed, correction-ready,
  approved, transfer, rejected and no-capacity events.
- [ ] Add idempotency keys and templates; transfer email includes old/new block,
  subjects, schedules, date and reason.
- [ ] Ensure enqueue/send failure leaves the primary transaction committed and
  notification retryable.
- [ ] Run notification and full backend tests.
- [ ] Commit `feat: notify students about operational events`.

### Task 7: Student-visible history and transfer notification UI

**Files:**
- Modify: `backend/app/historial/service.py`, `backend/app/consulta/router.py`
- Modify: `frontend/src/app/portal/seguimiento/seguimiento.component.ts`
- Modify: `frontend/src/app/portal/solicitud.service.ts`
- Test: `backend/tests/test_historial.py`, `backend/tests/test_consulta.py`,
  `frontend/src/app/portal/seguimiento/seguimiento.component.spec.ts`

- [ ] Write failing tests for own-history ownership, event ordering and hidden
  internal fields.
- [ ] Add public history DTO including creation, data/block changes, documents,
  observations, corrections, decisions and notifications.
- [ ] Render accessible timeline with loading/empty/error states.
- [ ] Verify no other student’s history or internal audit data is returned.
- [ ] Run focused/full tests and build.
- [ ] Commit `feat: show operational history to students`.

### Task 8: Final regression and deployment verification

**Files:**
- Modify only concrete verification/documentation issues.
- Test: full backend/frontend suites and browser/manual checks.

- [ ] Run `backend/.venv/bin/pytest -q`.
- [ ] Run frontend Karma suite and `npm run build`.
- [ ] Run `git diff --check`.
- [ ] Verify admin/auditor/student permissions and transfer concurrency.
- [ ] Verify dashboard/export filters match.
- [ ] Verify email idempotency and student timeline ownership.
- [ ] Verify migration on a disposable database and document environment
  limitations precisely.
- [ ] Commit only proven verification fixes.

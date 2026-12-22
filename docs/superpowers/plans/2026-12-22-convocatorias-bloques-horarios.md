# Convocatorias, bloques horarios y cupos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add administrative management of the single active convocatoria and its career-specific blocks, subjects, schedules, and cumulative daily quota increases, then let students choose one available block without choosing the convocatoria.

**Architecture:** Keep `Convocatoria` as the period already attached to `Solicitud`, add normalized `Materia`, `Bloque`, `BloqueMateriaHorario`, and `BloqueCupoIncremento` models, and resolve the active convocatoria inside the backend. Confirming a solicitud will lock the block row, calculate effective capacity from the initial quota plus increments, and count confirmed requests before assigning the block atomically. Angular will expose an admin catalog workflow and a student block-selection step using the existing standalone components and services.

**Tech Stack:** FastAPI, SQLAlchemy, Alembic, PostgreSQL, Pydantic, pytest, Angular 20, TypeScript, Jasmine/Karma, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-22-convocatorias-bloques-horarios-design.md`

## Global Constraints

- The student never sends or selects `convocatoria_id`; the backend resolves the only active convocatoria.
- At most one convocatoria may be active; activation must be transactional.
- A block belongs to exactly one convocatoria and one carrera and contains multiple subjects with only name and schedule.
- A block has an initial quota; daily quota additions are cumulative and cannot be negative or zero.
- Draft solicitudes do not consume quota; confirmation consumes one quota atomically.
- A confirmed solicitud cannot change block in this first version.
- Do not physically delete convocatorias, materias, or blocks referenced by history.
- Only `admin` mutates catalogs and quota; auditors can consult data needed for review.
- Preserve existing historical solicitudes and their convocatoria associations.
- Do not add classrooms, teachers, subject codes, waitlists, or per-subject block selection.
- Run backend tests with `backend/.venv/bin/pytest`; run frontend tests with the repository’s ChromeHeadless command.

---

## File Map

**Backend**

- Create `backend/app/catalogos/academic_models.py`: `Materia`, `Bloque`, `BloqueMateriaHorario`, and `BloqueCupoIncremento` SQLAlchemy models.
- Modify `backend/app/catalogos/models.py`: add active-convocation constraints/supporting fields only where they belong to the existing model.
- Create `backend/app/catalogos/academic_schemas.py`: request/response DTOs for subjects, blocks, schedules, quota additions, and active-convocation views.
- Create `backend/app/catalogos/admin_router.py`: admin-only CRUD and activation/quota operations.
- Modify `backend/app/catalogos/router.py`: public active-convocation and available-block reads.
- Create `backend/app/catalogos/academic_service.py`: validation, effective-capacity calculation, and transactional catalog operations.
- Modify `backend/app/solicitudes/models.py`: nullable draft block reference and confirmed-solicitud relationship.
- Modify `backend/app/solicitudes/schemas.py` and `backend/app/solicitudes/router.py`: block selection and server-side active-convocation resolution.
- Modify `backend/app/solicitudes/service.py`: confirmation-time block/capacity validation and assignment.
- Modify `backend/app/main.py`: register the admin academic router.
- Create `backend/app/infra/migrations/versions/0010_convocatorias_bloques_cupos.py`: schema migration.
- Modify `backend/app/catalogos/seed.py`: deterministic demo subjects, blocks, schedules, and initial quota.
- Create `backend/tests/test_convocatorias_bloques.py`: catalog, activation, visibility, and quota tests.
- Modify `backend/tests/test_solicitudes.py`: active-convocation and block confirmation tests.
- Modify `backend/tests/test_api_authz.py`: role restrictions for academic administration.
- Modify `backend/app/auditorias/router.py`, `backend/app/reportes/router.py`, `backend/tests/test_auditorias.py`, and `backend/tests/test_reportes.py` to include block data in operational views and exports.

**Frontend**

- Modify `frontend/src/app/portal/solicitud.service.ts`: active-convocation, available-block, and draft block API calls/types.
- Modify the student data component(s) that submit career/confirmation: render block selection and schedule summary.
- Create `frontend/src/app/admin/convocatorias/admin-convocatorias.service.ts`: admin catalog API client and types.
- Create `frontend/src/app/admin/convocatorias/convocatorias.component.ts`: convocatoria list, create/edit, activate/deactivate, and block entry point.
- Create `frontend/src/app/admin/convocatorias/convocatorias.component.spec.ts`: component behavior tests.
- Create `frontend/src/app/admin/convocatorias/bloque-editor.component.ts`: block, subject, schedule, and quota-increment editor.
- Create `frontend/src/app/admin/convocatorias/bloque-editor.component.spec.ts`: validation and quota tests.
- Modify `frontend/src/app/admin/layout/admin-layout.component.ts`: navigation entry.
- Modify `frontend/src/app/app.routes.ts`: protected admin convocatoria route.
- Modify portal, detail, report, and export components to display selected block and schedules.

**Documentation**

- Modify `README.md`: describe active-convocation behavior, block selection, and daily quota additions.
- Modify `docs/OPERACION_PRODUCCION.md`: document activation, quota increases, and operational checks.

---

### Task 1: Add database models and migration

**Files:**
- Create: `backend/app/catalogos/academic_models.py`
- Modify: `backend/app/catalogos/models.py`
- Modify: `backend/app/solicitudes/models.py`
- Create: `backend/app/infra/migrations/versions/0010_convocatorias_bloques_cupos.py`
- Test: `backend/tests/test_migraciones.py`

**Interfaces:**
- Produces `Materia`, `Bloque`, `BloqueMateriaHorario`, and `BloqueCupoIncremento`.
- `Bloque` exposes `cupo_inicial` and references `convocatoria_id` and `carrera_id`.
- `Solicitud.bloque_id` is nullable for drafts and non-null for confirmed requests.
- `BloqueCupoIncremento` stores `bloque_id`, `fecha`, `cantidad`, `actor_usuario_id`, `idempotency_key`, and `created_at`.

- [ ] **Step 1: Write failing model/migration tests**

Add tests that create a convocatoria, carrera, block, two subjects with schedules, and an increment; assert foreign keys, uniqueness of a subject inside one block, and that a draft can have no block.

```python
def test_academic_tables_support_block_contents(db):
    convocatoria = Convocatoria(nombre="Ingreso 2027", anio=2027, activa=False)
    carrera = Carrera(nombre="Contador", codigo="CP", activa=True)
    db.add_all([convocatoria, carrera])
    db.flush()
    materia = Materia(nombre="Introducción a la Economía", activa=True)
    db.add(materia)
    db.flush()
    bloque = Bloque(
        convocatoria_id=convocatoria.id,
        carrera_id=carrera.id,
        nombre="Turno mañana",
        cupo_inicial=20,
        activo=True,
    )
    db.add(bloque)
    db.flush()
    db.add(BloqueMateriaHorario(
        bloque_id=bloque.id, materia_id=materia.id,
        dia_semana="LUNES", hora_inicio="08:00", hora_fin="10:00",
    ))
    db.commit()
    assert db.get(Bloque, bloque.id).cupo_inicial == 20
```

- [ ] **Step 2: Run migration/model tests and verify failure**

Run: `cd backend && .venv/bin/pytest tests/test_migraciones.py -q`

Expected: FAIL because the new tables/models do not exist.

- [ ] **Step 3: Implement models and constraints**

Use SQLAlchemy 2 typed mappings. Add:

```python
class Materia(Base):
    __tablename__ = "materias"
    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(160))
    activa: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
```

Add the equivalent `Bloque`, `BloqueMateriaHorario`, and `BloqueCupoIncremento` mappings with foreign keys, non-null constraints, and unique constraints for `(bloque_id, materia_id)` and `(bloque_id, idempotency_key)`. Add `Solicitud.bloque_id` as a nullable foreign key.

- [ ] **Step 4: Implement Alembic revision `0010`**

Create the tables in dependency order, add indexes for active convocatoria/block lookups and request occupancy, then add `solicitudes.bloque_id`. The downgrade must remove the column and tables in reverse dependency order.

- [ ] **Step 5: Run migration tests**

Run: `cd backend && .venv/bin/pytest tests/test_migraciones.py -q`

Expected: PASS, including upgrade/downgrade checks.

- [ ] **Step 6: Commit**

```bash
git add backend/app/catalogos backend/app/solicitudes/models.py backend/app/infra/migrations/versions/0010_convocatorias_bloques_cupos.py backend/tests/test_migraciones.py
git commit -m "feat: add academic block and quota models"
```

### Task 2: Implement active-convocation and academic catalog services

**Files:**
- Create: `backend/app/catalogos/academic_service.py`
- Create: `backend/app/catalogos/academic_schemas.py`
- Modify: `backend/app/catalogos/models.py`
- Test: `backend/tests/test_convocatorias_bloques.py`

**Interfaces:**
- `get_active_convocatoria(db) -> Convocatoria | None`
- `activate_convocatoria(db, convocatoria_id) -> Convocatoria`
- `effective_capacity(db, bloque_id) -> int`
- `available_capacity(db, bloque_id) -> int`
- `add_quota(db, bloque_id, cantidad, fecha, actor_usuario_id, idempotency_key) -> BloqueCupoIncremento`
- `list_available_blocks(db, convocatoria_id, carrera_id) -> list[Bloque]`

- [ ] **Step 1: Write failing service tests**

Cover: no active convocatoria, activation deactivates the previous one, two concurrent activation attempts cannot leave two active rows, zero/negative increments reject, repeated idempotency key returns the original increment, and effective capacity equals initial quota plus additions minus confirmed requests.

```python
def test_quota_additions_are_cumulative(db, block, admin):
    add_quota(db, block.id, 5, date(2027, 1, 10), admin.id, "op-1")
    add_quota(db, block.id, 3, date(2027, 1, 11), admin.id, "op-2")
    assert effective_capacity(db, block.id) == block.cupo_inicial + 8
```

- [ ] **Step 2: Run service tests and verify failure**

Run: `cd backend && .venv/bin/pytest tests/test_convocatorias_bloques.py -q`

Expected: FAIL because service functions and schemas are absent.

- [ ] **Step 3: Implement schemas and service operations**

Use Pydantic models with explicit fields for `MateriaCreate`, `MateriaUpdate`, `BloqueCreate`, `BloqueUpdate`, `HorarioCreate`, `CupoIncrementoCreate`, and read models. Validate positive quota, valid `HH:MM` values, `hora_inicio < hora_fin`, active career/convocation references, and block career/convocation consistency.

- [ ] **Step 4: Implement exclusive activation**

Lock the convocatoria state during activation, set every other active convocatoria false, set the target true, and commit once. Return `409` for missing/deleted targets and `422` for invalid business data. Use the database’s partial unique index or equivalent PostgreSQL constraint to enforce one active row.

- [ ] **Step 5: Implement cumulative quota and occupancy calculation**

Sum `cupo_inicial` and all increment quantities. Count only confirmed requests associated with the block. Perform the count under the block row lock for confirmation paths; keep read-only dashboard calculations consistent with the same formula.

- [ ] **Step 6: Run service tests**

Run: `cd backend && .venv/bin/pytest tests/test_convocatorias_bloques.py -q`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add backend/app/catalogos/academic_service.py backend/app/catalogos/academic_schemas.py backend/app/catalogos/models.py backend/tests/test_convocatorias_bloques.py
git commit -m "feat: add active convocatoria and quota services"
```

### Task 3: Add backend admin and public catalog APIs

**Files:**
- Create: `backend/app/catalogos/admin_router.py`
- Modify: `backend/app/catalogos/router.py`
- Modify: `backend/app/main.py`
- Modify: `backend/tests/test_convocatorias_bloques.py`
- Modify: `backend/tests/test_api_authz.py`

**Interfaces:**
- Admin endpoints: `GET/POST/PATCH /admin/convocatorias`, `POST /admin/convocatorias/{id}/activar`, `POST /admin/convocatorias/{id}/desactivar`.
- Admin endpoints: `GET/POST/PATCH /admin/materias`, `GET/POST/PATCH /admin/bloques`, block schedule CRUD, `POST /admin/bloques/{id}/cupos`.
- Public endpoints: `GET /catalogos/convocatoria-activa`, `GET /catalogos/bloques?carrera_id=...`, `GET /catalogos/bloques/{id}`.

- [ ] **Step 1: Write failing API authorization and contract tests**

Assert admin can mutate, auditor receives `403` for mutations but can read, alumno can read only active available blocks for its career, inactive/closed data is excluded, and the public response never accepts a student-supplied convocatoria id.

- [ ] **Step 2: Run API tests and verify failure**

Run: `cd backend && .venv/bin/pytest tests/test_convocatorias_bloques.py tests/test_api_authz.py -q`

Expected: FAIL because routers are not registered.

- [ ] **Step 3: Implement admin router**

Use existing auth dependencies and return `409` for duplicate/immutable relationships, `404` for missing resources, and `422` for invalid schedules or quota quantities. Capture the authenticated admin ID when recording quota additions.

- [ ] **Step 4: Implement public catalog reads**

Return the active convocatoria and block details with subject names, day, start, and end times. Filter by active convocatoria, active career, active block, and career ID. Do not expose historical blocks through the student endpoint.

- [ ] **Step 5: Register routers and run tests**

Run: `cd backend && .venv/bin/pytest tests/test_convocatorias_bloques.py tests/test_api_authz.py -q`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add backend/app/catalogos/admin_router.py backend/app/catalogos/router.py backend/app/main.py backend/tests/test_convocatorias_bloques.py backend/tests/test_api_authz.py
git commit -m "feat: expose academic catalog APIs"
```

### Task 4: Integrate block selection and atomic confirmation

**Files:**
- Modify: `backend/app/solicitudes/schemas.py`
- Modify: `backend/app/solicitudes/router.py`
- Modify: `backend/app/solicitudes/service.py`
- Modify: `backend/tests/test_solicitudes.py`
- Modify: `backend/tests/test_constancia.py`
- Modify: `backend/tests/test_consulta.py`

**Interfaces:**
- Draft update accepts `bloque_id` but resolves/validates it against the server’s active convocatoria and solicitud career.
- Confirmation response includes block name, subjects, schedules, and occupied/effective capacity snapshot.

- [ ] **Step 1: Write failing request-flow tests**

Cover automatic active convocatoria assignment, rejection of a client-provided mismatched convocatoria, draft block selection, changing block in draft, rejection without block, rejection when full, and rejection of block changes after confirmation.

```python
def test_confirm_assigns_selected_block_and_consumes_capacity(client, alumno_token, block):
    draft = create_draft(client, alumno_token)
    select_block(client, alumno_token, draft["id"], block.id)
    response = confirm(client, alumno_token, draft["id"])
    assert response.status_code == 200
    assert response.json()["bloque"]["id"] == block.id
```

- [ ] **Step 2: Run request tests and verify failure**

Run: `cd backend && .venv/bin/pytest tests/test_solicitudes.py tests/test_constancia.py tests/test_consulta.py -q`

Expected: FAIL because requests have no block selection/assignment.

- [ ] **Step 3: Add draft selection validation**

Accept only a block in the active convocatoria whose career matches the solicitud. Allow replacement while status is `BORRADOR`; reject selection for confirmed, rejected, or closed states using the project’s existing error conventions.

- [ ] **Step 4: Resolve active convocatoria server-side**

At draft creation and confirmation, query the single active convocatoria and derive it in the service. Preserve the existing unique `(convocatoria_id, dni)` rule. If no active/open convocatoria exists, return the existing domain-level “period closed” error.

- [ ] **Step 5: Implement atomic confirmation**

Within the existing confirmation transaction, lock the block row, re-read its status and active convocatoria, calculate effective capacity, count confirmed solicitudes, reject when occupied is equal to capacity, set `solicitud.bloque_id`, and confirm. Ensure rollback leaves no partial assignment.

- [ ] **Step 6: Add block data to document-facing responses**

Extend constancia, consultation, audit detail, and report/export source schemas with block name and subject schedules without breaking clients that consume existing fields.

- [ ] **Step 7: Run focused and full backend tests**

Run:

```bash
cd backend
.venv/bin/pytest tests/test_solicitudes.py tests/test_constancia.py tests/test_consulta.py -q
.venv/bin/pytest -q
```

Expected: all focused tests and the complete backend suite pass.

- [ ] **Step 8: Commit**

```bash
git add backend/app/solicitudes backend/tests/test_solicitudes.py backend/tests/test_constancia.py backend/tests/test_consulta.py
git commit -m "feat: assign student requests to academic blocks"
```

### Task 5: Add Angular student block selection

**Files:**
- Modify: `frontend/src/app/portal/solicitud.service.ts`
- Modify: `frontend/src/app/portal/datos-personales/datos-personales.component.ts`
- Modify: `frontend/src/app/portal/datos-personales/datos-personales.component.spec.ts`
- Create or modify: the corresponding portal component spec
- Modify: `frontend/src/app/portal/seguimiento/seguimiento.component.ts`
- Modify: `frontend/src/app/portal/seguimiento/seguimiento.component.spec.ts`

**Interfaces:**
- Add typed `ActiveConvocatoria`, `AvailableBlock`, `BlockSubjectSchedule`, and `BlockDetail` interfaces.
- Service methods: `getActiveConvocatoria()`, `getAvailableBlocks(carreraId)`, `getBlockDetail(blockId)`, `selectBlock(solicitudId, blockId)`.

- [ ] **Step 1: Write failing service/component tests**

Test that the portal loads the active convocatoria, requests blocks after career selection, renders subject names and schedules, sends only `bloque_id` for draft selection, displays no-block/closed/full states, and does not render a convocatoria selector.

- [ ] **Step 2: Run frontend focused tests and verify failure**

Run: `cd frontend && CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless --include='**/solicitud.service.spec.ts'`

Expected: FAIL because the new service methods and block view do not exist.

- [ ] **Step 3: Implement typed service methods**

Use the existing API base URL, auth interceptor, and observable conventions. Map API errors `409` full block and closed convocatoria to messages suitable for the form.

- [ ] **Step 4: Implement block selection view**

After career selection, show cards or a compact list containing block name, available quota, and all subject schedules. Allow selecting/replacing a block only while the request is a draft. Keep the existing form confirmation path and show the selected block in the confirmation summary.

- [ ] **Step 5: Display confirmed block in tracking**

Show selected block and its subject schedule in `/portal/seguimiento/:id`; preserve the current status and observation UI.

- [ ] **Step 6: Run focused and complete frontend tests**

Run:

```bash
cd frontend
CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless
npm run build
```

Expected: all tests pass and the production build succeeds.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/app/portal
git commit -m "feat: let students choose an available block"
```

### Task 6: Add Angular administration for convocatorias, blocks, schedules, and quotas

**Files:**
- Create: `frontend/src/app/admin/convocatorias/admin-convocatorias.service.ts`
- Create: `frontend/src/app/admin/convocatorias/convocatorias.component.ts`
- Create: `frontend/src/app/admin/convocatorias/convocatorias.component.spec.ts`
- Create: `frontend/src/app/admin/convocatorias/bloque-editor.component.ts`
- Create: `frontend/src/app/admin/convocatorias/bloque-editor.component.spec.ts`
- Modify: `frontend/src/app/admin/layout/admin-layout.component.ts`
- Modify: `frontend/src/app/app.routes.ts`

**Interfaces:**
- `AdminConvocatoriasService` provides CRUD, activation, deactivation, block CRUD, schedule CRUD, and `addQuota(blockId, cantidad, fecha, idempotencyKey)`.
- Route: `/admin/convocatorias`, protected by `roleGuard('admin')`.

- [ ] **Step 1: Write failing admin component tests**

Cover initial list, create/edit forms, active badge, activation confirmation, single-active behavior, block filtering by career/convocatoria, subject name and schedule editing, quota addition validation, and display of cumulative/effective/available capacity.

- [ ] **Step 2: Run focused tests and verify failure**

Run: `cd frontend && CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless --include='**/convocatorias.component.spec.ts' --include='**/bloque-editor.component.spec.ts'`

Expected: FAIL because the route and components are absent.

- [ ] **Step 3: Implement the admin service**

Use the existing `HttpClient` patterns and return typed observables. Generate the idempotency key once per quota-addition submission and retain it through a retry of the same request.

- [ ] **Step 4: Implement convocatoria ABM**

Render name, year, open/close dates, active state, and actions. Activation must ask for confirmation; after success refresh the list so only one row is active. Disallow delete when the API reports historical associations.

- [ ] **Step 5: Implement block editor**

Require career, block name, and non-negative initial quota. Manage a list of subjects with only name, day, start time, and end time. Validate start before end and prevent duplicate subjects in one block.

- [ ] **Step 6: Implement daily quota additions**

Show initial quota, accumulated additions, effective capacity, occupied count, and available count. Provide a quantity/date form accepting only positive integers and refresh the increment history after success.

- [ ] **Step 7: Register navigation and route**

Add the admin navigation item and lazy-loaded component under `/admin/convocatorias` with the admin-only role guard.

- [ ] **Step 8: Run frontend tests and build**

Run:

```bash
cd frontend
CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless
npm run build
```

Expected: all frontend tests and build pass.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/app/admin/convocatorias frontend/src/app/admin/layout/admin-layout.component.ts frontend/src/app/app.routes.ts
git commit -m "feat: add convocatoria and block administration"
```

### Task 7: Update audit, reporting, seed data, and documentation

**Files:**
- Modify: `backend/app/auditorias/router.py`
- Modify: `backend/app/reportes/router.py`
- Modify: `frontend/src/app/auditoria/detalle/detalle.component.ts`
- Modify: `frontend/src/app/auditoria/exportaciones/exportaciones.component.ts`
- Modify: `backend/app/catalogos/seed.py`
- Modify: `README.md`
- Modify: `docs/OPERACION_PRODUCCION.md`
- Test: `backend/tests/test_reportes.py`, `backend/tests/test_auditorias.py`, relevant frontend specs

**Interfaces:**
- Existing audit/report response contracts gain optional block summary fields without removing current fields.
- Demo seed creates one inactive historical convocatoria and one active convocatoria with two blocks, multiple named subjects, schedules, and quota additions.

- [ ] **Step 1: Write failing presentation/report tests**

Assert audit detail displays block and schedules, exports include block and subject schedule columns, and demo seed produces usable blocks without changing existing seed users.

- [ ] **Step 2: Run focused tests and verify failure**

Run: `cd backend && .venv/bin/pytest tests/test_reportes.py tests/test_auditorias.py -q`

Expected: FAIL because responses do not contain block information.

- [ ] **Step 3: Extend backend report/audit projections**

Load the selected block and its schedule rows using explicit joins or service DTOs. Preserve stable ordering by day and start time.

- [ ] **Step 4: Update frontend audit/export displays**

Render block name, subjects, and schedules in detail and export previews; keep narrow table behavior and existing icon/action conventions.

- [ ] **Step 5: Update deterministic demo seed**

Use names and schedules only, set an initial quota, and add at least one daily increment through the same service path used by administration.

- [ ] **Step 6: Document operations**

Document how to activate one convocatoria, configure blocks, add quota daily, verify occupancy, and recover from a failed/retried quota request. Do not document credentials or production secrets.

- [ ] **Step 7: Run tests and commit**

```bash
cd backend && .venv/bin/pytest -q
cd ../frontend && CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless && npm run build
git add backend frontend README.md docs/OPERACION_PRODUCCION.md
git commit -m "feat: show academic block data across operations"
```

Expected: backend suite, frontend suite, and frontend build pass.

### Task 8: End-to-end verification and deployment readiness

**Files:**
- Modify: `scripts/e2e.sh` if the existing workflow needs block setup.
- Modify: `README.md` only for verified command/output changes.
- Test: `backend/tests/test_config_deploy.py`, full backend/frontend suites.

- [ ] **Step 1: Validate compose and migration**

Run:

```bash
docker compose -f infra/docker-compose.yml config --quiet
cd backend && .venv/bin/alembic upgrade head
```

Expected: compose config succeeds and migration `0010` applies.

- [ ] **Step 2: Run complete automated verification**

Run:

```bash
cd backend && .venv/bin/pytest -q
cd ../frontend
CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless
npm run build
```

Expected: all backend/frontend tests pass and build succeeds.

- [ ] **Step 3: Verify the critical browser flow**

Exercise: activate convocatoria A, configure carrera and block, add initial quota, add a daily increment, open the student portal, confirm the active convocatoria is automatic, select the block, confirm two students, verify available quota, attempt one confirmation beyond capacity, and verify the rejection does not create a confirmed solicitud.

- [ ] **Step 4: Verify role boundaries**

Check admin mutation success, auditor read-only access, alumno access only to its own draft/confirmed request, and that a client cannot select a different convocatoria by manipulating request payloads.

- [ ] **Step 5: Commit verified documentation**

```bash
git add scripts/e2e.sh README.md
git commit -m "test: verify academic block enrollment flow"
```


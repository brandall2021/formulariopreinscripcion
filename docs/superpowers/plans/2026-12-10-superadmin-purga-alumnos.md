# Superadmin y purga definitiva de alumnos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Habilitar el rol superadmin inicial `cpereyra@face.unt.edu.ar` para eliminar permanentemente alumnos, todas sus relaciones y PDFs mediante una purga reintentable.

**Architecture:** La configuración `SUPERADMIN_EMAIL` inicializa la cuenta Google superadmin y el rol hereda los accesos administrativos existentes. Un endpoint exclusivo de superadmin crea una operación durable; Celery elimina idempotentemente los objetos MinIO y después borra el grafo relacional en una transacción, mientras el frontend muestra estado y permite reintentar errores.

**Tech Stack:** FastAPI, SQLAlchemy, Alembic, PostgreSQL, MinIO, Celery/Redis, Angular 20, Google Identity Services, pytest, Jasmine/Karma.

**Spec:** `docs/superpowers/specs/2026-12-10-superadmin-purga-alumnos-design.md`

## Global Constraints

- `SUPERADMIN_EMAIL` tendrá como valor inicial `cpereyra@face.unt.edu.ar`.
- Si `SUPERADMIN_EMAIL` está vacío, no se provisiona ninguna cuenta superadmin y las rutas de purga quedan inaccesibles.
- El bootstrap de superadmin asegura que la cuenta configurada exista, tenga rol `superadmin` y esté activa.
- El superadmin autentica exclusivamente con Google y hereda todas las rutas de `admin`.
- Solo `superadmin` puede purgar alumnos o reintentar una purga.
- Confirmar la purga requiere el DNI exacto normalizado.
- La purga elimina todas las versiones físicas y delete markers de MinIO antes de borrar registros PostgreSQL; no hay cascadas globales.
- El trabajo es idempotente y reintentable; no se marca completado mientras falle MinIO o PostgreSQL.
- Al completarse, el registro de operación queda sin DNI, correo ni ID del alumno.
- Las fallas no guardan claves MinIO, contenido de archivos ni datos personales en mensajes/logs.
- No borrar alumno ni archivos reales durante pruebas; usar PostgreSQL de test y un fake de MinIO.

## Review Focus

- Email no verificado, distinto de `SUPERADMIN_EMAIL` o token de admin regular: no puede recibir rol ni usar la purga; Task 1.
- `SUPERADMIN_EMAIL` vacío o escrito con espacios/mayúsculas: vacío deshabilita bootstrap; valores no vacíos se normalizan antes de comparar; Task 1.
- `SUPERADMIN_EMAIL` vacío en Dokploy no debe activar el compose default; unset mantiene el correo inicial; Task 5.
- DNI de confirmación con dígitos distintos: no crea operación ni cambia el estado del alumno; Task 3.
- Fallo del segundo objeto MinIO tras borrar el primero: alumno y relaciones permanecen, operación reintentable; Task 2.
- Redelivery concurrente del mismo trabajo: las relaciones no se borran dos veces ni se marca como error; Task 2.
- PDF anterior reemplazado o no vigente: también se elimina su objeto; Task 2.
- Bucket MinIO versionado: se eliminan versiones físicas y delete markers sin tocar objetos con solo un prefix común; Task 2.
- Broker `.delay` encola y luego lanza error: la API no debe reabrir una operación `PROCESANDO`; Task 3.
- Reload tras crear una purga: al abrir de nuevo la ficha, el superadmin recupera la operación activa y puede reanudar polling/retry; Task 4.
- Errores internos o claves MinIO que contienen DNI: nunca se exponen en status ni logs; Tasks 2–3.

---

### Task 1: Bootstrap y permisos de superadmin

**Files:**
- Modify: `backend/app/infra/config.py`
- Modify: `backend/app/catalogos/seed.py`
- Modify: `backend/app/main.py`
- Modify: `backend/app/auth/service.py`
- Modify: `backend/app/auth/deps.py`
- Modify: `backend/app/auth/cli.py`
- Modify: `backend/app/auth/users_router.py`
- Modify: `backend/tests/test_auth_google_only.py`
- Modify: `backend/tests/test_admin_users.py`
- Modify: `backend/tests/test_api_authz.py`
- Modify: `frontend/src/app/core/auth.service.ts`
- Modify: `frontend/src/app/core/auth.service.spec.ts`
- Modify: `frontend/src/app/core/auth.guard.ts`
- Modify: `frontend/src/app/admin/layout/admin-layout.component.ts`
- Modify: `frontend/src/app/admin/layout/admin-layout.component.spec.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.spec.ts`

**Interfaces:**
- Produces: `Settings.superadmin_email: str = "cpereyra@face.unt.edu.ar"`.
- Produces: `ensure_superadmin(db: Session, email: str) -> Usuario | None`, called on startup regardless of `SEED_DEMO`; empty email disables bootstrap.
- Produces: Google JWT with `rol="superadmin"` only when the verified email matches the configured account and its local row is active.
- Produces: `require_roles("admin")` accepts active local roles `admin` or `superadmin`; `require_roles("superadmin")` accepts only the configured active superadmin.
- Produces: frontend `AuthService.hasRole("admin")` returns true for `admin` and `superadmin`; `hasRole("superadmin")` only for superadmin.

- [x] **Step 1: Write failing backend identity/authorization tests**

In `test_auth_google_only.py` add:

- `test_google_asigna_superadmin_solo_al_email_configurado`: verified configured email gets `rol=superadmin`; a different active admin gets `rol=admin`.
- `test_bootstrap_crea_y_activa_superadmin_configurado_sin_password`: missing configured row is created with `password_hash=None`; an existing row is set to `rol="superadmin"` and `activo=True`.
- `test_superadmin_email_normaliza_espacios_y_mayusculas`: configured email `" CPereyra@Face.UNT.edu.ar "` matches the verified address; another email is not elevated.
- `test_bootstrap_no_crea_superadmin_si_email_vacio`: empty configuration creates no row/role and Google authentication never issues a superadmin claim.
- `test_superadmin_ruta_admin_hereda_permisos`: superadmin token for active local superadmin can access an admin-only route.
- `test_admin_no_puede_usar_ruta_superadmin`: admin role receives `403` for `require_roles("superadmin")`.
- In `test_admin_users.py`, assert an admin cannot create or change another user to `superadmin`.
- In `test_admin_users.py`, assert the configured superadmin cannot be deactivated by user management.

Keep `test_jwt_alumno_vigente_es_rechazado_si_fue_desactivado`; update token helpers in `test_api_authz.py` only if required for a configured superadmin fixture.

- [x] **Step 2: Run tests and verify RED**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_auth_google_only.py tests/test_admin_users.py -q`

Expected: FAIL because only `admin|auditor` roles exist and no configured superadmin bootstrap is present.

- [x] **Step 3: Implement backend superadmin bootstrap and role inheritance**

Add `superadmin_email: str = "cpereyra@face.unt.edu.ar"` to `Settings`. Implement `ensure_superadmin` to normalize the configured email, create it as `Usuario(email=email, password_hash=None, rol="superadmin", activo=True)` if absent, and set both `rol="superadmin"` and `activo=True` if present. Call it at startup independently of demo seeding. In `authenticate_google`, retain the Google-verified identity and local active-account check, and issue the superadmin claim only for the configured email. In `require_roles`, permit superadmin when a route requests `admin`, but permit `require_roles("superadmin")` only for the matching configured identity and local row. Do not accept `superadmin` through `UsuarioCreate`. The users API rejects deactivation of the configured superadmin; the config is the mechanism to transfer/revoke the bootstrap privilege.

- [x] **Step 4: Run targeted backend tests**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_auth_google_only.py tests/test_admin_users.py -q`

Expected: PASS.

- [x] **Step 5: Write failing frontend superadmin inheritance tests**

In `auth.service.spec.ts`, assert an admin-only menu/guard permission is true for a decoded `superadmin` token, while `auditor` and `admin` are false for `hasRole("superadmin")`. In `admin-layout.component.spec.ts`, assert superadmin sees all admin navigation links. In `admin-users.component.spec.ts`, assert superadmin can see user management while regular admin cannot assign the superadmin role and the form remains limited to auditor/admin.

- [x] **Step 6: Run tests and verify RED**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/core/auth.service.spec.ts --include src/app/admin/layout/admin-layout.component.spec.ts --include src/app/admin/users/admin-users.component.spec.ts`

Expected: FAIL because role guards/layout use exact role equality and do not include superadmin.

- [x] **Step 7: Implement frontend role inheritance**

Update `AuthService.hasRole`, route guards and role-filtered menu visibility. Show `Superadministrador` in the user table. Keep role-creation options `admin|auditor`; do not expose a superadmin promotion control.

- [x] **Step 8: Run frontend tests and backend suite**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/core/auth.service.spec.ts --include src/app/admin/layout/admin-layout.component.spec.ts --include src/app/admin/users/admin-users.component.spec.ts`

Expected: PASS.

Run: `cd backend; .venv/Scripts/python -m pytest -q`

Expected: all backend tests PASS.

- [x] **Step 9: Commit**

```bash
git add backend/app/infra/config.py backend/app/catalogos/seed.py backend/app/main.py backend/app/auth backend/tests frontend/src/app/core/auth.service.ts frontend/src/app/core/auth.service.spec.ts frontend/src/app/core/auth.guard.ts frontend/src/app/admin/layout frontend/src/app/admin/users
git commit -m "feat: bootstrap superadmin Google role"
```

### Task 2: Durable purge operation and idempotent storage/database worker

**Files:**
- Modify: `backend/app/infra/storage.py`
- Create: `backend/app/alumnos/purge_models.py`
- Create: `backend/app/alumnos/purge_service.py`
- Create: `backend/app/infra/migrations/versions/0009_purga_alumnos.py`
- Modify: `backend/worker/tasks.py`
- Modify: `backend/app/main.py`
- Create: `backend/tests/test_purga_alumnos.py`
- Modify: `backend/tests/test_migraciones.py`

**Interfaces:**
- Consumes: superadmin/bootstrap config from Task 1.
- Produces:
  - `PurgaAlumno(id: UUID, alumno_id: int | None, actor: str, estado: str, intentos: int, ultimo_error_code: str | None, created_at, updated_at, completed_at)`.
  - States `PENDIENTE`, `PROCESANDO`, `REINTENTABLE`, `COMPLETADA`.
  - `ObjectStore.delete_object(key: str) -> None`, removes every MinIO version/delete marker and is idempotent for missing objects.
  - `solicitar_purga(db, alumno_id, dni, actor) -> PurgaAlumno`.
  - `procesar_purga(operacion_id, db, store) -> PurgaAlumno`.
  - Celery task `alumnos.purgar`, which calls the service and retries transient failures; exhaustion leaves `REINTENTABLE`.

- [x] **Step 1: Write failing purge-service tests**

Create a fixture with an alumno and all related records: consent, solicitudes, historial, notificación, auditoría, observaciones, documentos and at least two `DocumentoVersion` rows (one replaced). Use a fake object store that records deleted keys.

Add:

- `test_purga_elimina_todas_las_versiones_y_relaciones`: all object keys are deleted, all linked DB rows are removed, unrelated student remains, operation is `COMPLETADA` with `alumno_id is None`.
- `test_purga_reintenta_si_falla_un_objeto_y_no_borra_postgres`: one delete raises; operation is `REINTENTABLE`, alumno is inactive and all relational data stays.
- `test_purga_idempotente_si_objeto_ya_no_existe`: missing key is treated as already deleted and purge completes.
- `test_purga_redelivery_de_operacion_completada_no_repite_el_borrado`: completed task returns completed without failure.
- `test_confirmacion_dni_incorrecta_no_crea_operacion`: mismatch raises `ValueError` and no operation/state change occurs.
- `test_purga_borra_documentos_reemplazados_y_todas_sus_versiones`: each version key is deleted regardless of document state/current version.
- `test_object_store_borra_todas_las_versiones_y_delete_markers`: in a versioned-bucket fake, removes all versions/markers for the exact key without touching prefix siblings.
- `test_purga_error_almacenamiento_no_filtra_datos_personales`: stored error and logs contain no DNI, email or MinIO key.
- `test_purga_conserva_relaciones_hasta_borrar_todos_los_objetos`: while an object deletion fails, all SQL rows remain.
- `test_purga_borra_otp_del_correo_del_alumno`: removes OTP rows tied to the purged email but preserves OTP rows for a different email.

- [x] **Step 2: Run tests and verify RED**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_purga_alumnos.py -q`

Expected: FAIL because model, service, storage delete and migration do not exist.

- [x] **Step 3: Add purge state model and migration**

Create revision `0009`, `down_revision="0008"`, table `eliminaciones_alumnos` with UUID primary key, nullable integer `alumno_id` without an FK, actor email, state, attempt count, generic `ultimo_error_code`, timestamps and completed timestamp. Add indexes for `(estado, created_at)` and `alumno_id`. On completion set `alumno_id=NULL`; the table must contain no student DNI/email/object key.

- [x] **Step 4: Add idempotent object deletion**

Implement `ObjectStore.delete_object(key)` by listing with `include_version=True` and removing every exact-key version via `version_id`, including delete markers. Suppress only S3 codes `NoSuchKey` and `NoSuchObject`; propagate all other failures. Unit-test versioned-bucket removal, missing-object idempotence and access-denied propagation.

- [x] **Step 5: Implement purge service**

`solicitar_purga` locks the Alumno row with `SELECT ... FOR UPDATE`, normalizes and compares the entire DNI, rejects missing student/mismatch/another active purge, marks alumno inactive and creates a pending operation in one DB commit. `procesar_purga` atomically claims only pending/retryable work, loads all object keys through alumno→solicitud→documento→version, deletes every key before DB purge, then deletes in order: consentimientos, OTP codes for the student's normalized email, notificaciones, historial_estados, observaciones, documento_versiones, auditorias, documentos, solicitudes, alumno. Mark completion and set `alumno_id=None` in that same final DB transaction. If storage/database fails, roll back relational deletions, keep student rows, store only a generic error code, set retryable in a fresh transaction, and raise for Celery retry. A redelivered completed operation is a no-op.

- [x] **Step 6: Add Celery purge worker**

Register task `alumnos.purgar` in `backend/worker/tasks.py` with `max_retries=5` and countdown `60 * 2 ** self.request.retries`. Claim work atomically with an update conditioned on `PENDIENTE|REINTENTABLE`; redeliveries of `PROCESANDO|COMPLETADA` do not repeat deletion. Build `ObjectStore` from `get_settings()` and always open/close `SessionLocal`. On final retry exhaustion mark `REINTENTABLE` with a generic error code. Do not log email, DNI, object keys or PDF data.

- [x] **Step 7: Run purge tests and migration test**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_purga_alumnos.py tests/test_migraciones.py -q`

Expected: PASS; Alembic reports a single `0009` head after migration test.

- [x] **Step 8: Run all backend tests**

Run: `cd backend; .venv/Scripts/python -m pytest -q`

Expected: all backend tests PASS.

- [x] **Step 9: Commit**

```bash
git add backend/app/infra/storage.py backend/app/alumnos/purge_models.py backend/app/alumnos/purge_service.py backend/app/infra/migrations/versions/0009_purga_alumnos.py backend/worker/tasks.py backend/app/main.py backend/tests/test_purga_alumnos.py backend/tests/test_migraciones.py
git commit -m "feat: add retryable student data purge"
```

### Task 3: Superadmin purge API and operation status

**Files:**
- Create: `backend/app/alumnos/purge_router.py`
- Modify: `backend/app/main.py`
- Modify: `backend/tests/test_purga_alumnos.py`

**Interfaces:**
- Consumes: Task 1 `require_roles("superadmin")`; Task 2 `PurgaAlumno` and `solicitar_purga`.
- Produces:
  - `POST /admin/alumnos/{alumno_id}/eliminacion` with `{confirmacion_dni: str}` → `202 {operacion_id: UUID, estado: str}`.
  - `GET /admin/alumnos/eliminaciones/{operacion_id}` → `{operacion_id, estado, intentos, created_at, updated_at, completed_at}`; no student PII.
  - `GET /admin/alumnos/{alumno_id}/eliminacion-activa` → current pending/processing/retryable operation without student ID/PII, for recovery after reload.
  - `POST /admin/alumnos/eliminaciones/{operacion_id}/reintentar` only if state is `REINTENTABLE`; queues same operation and returns `202`.

- [x] **Step 1: Write failing API tests**

In `test_purga_alumnos.py`, use ASGI client with actual role guards and dependency overrides. Add:

- superadmin correct DNI returns `202`, sets alumno inactive and queues one task;
- wrong DNI returns `409`, no task and no state change;
- active admin and auditor both receive `403`;
- missing alumno returns `404`;
- duplicate pending purge returns `409`;
- status returns operation data without `alumno_id`, DNI, email, object key or error text;
- retry only queues a `REINTENTABLE` operation; pending/completed returns `409`;
- broker `.delay` error marks a still-`PENDIENTE` operation retryable; if a worker already claimed it, the API preserves `PROCESANDO`;
- active-operation lookup returns the same UUID without student data and only to superadmin.

- [x] **Step 2: Run API tests and verify RED**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_purga_alumnos.py -q`

Expected: FAIL because purge endpoints are not registered.

- [x] **Step 3: Implement admin API**

Create router under `/admin/alumnos` with router-level `Depends(require_roles("superadmin"))`. Add request/status schemas with the exact shapes above. Generate a new operation ID only after confirming no pending/processing/retryable operation exists. Enqueue `alumnos.purgar.delay(str(operation.id))`; on broker failure, compare-and-set only a still-pending operation to `REINTENTABLE`, preserving a worker's `PROCESANDO` claim. Add a safe active-operation lookup by alumno path. On retry, atomically transition retryable to pending before enqueue. Status returns only operation ID, state, attempts and timestamps; never expose `alumno_id`, raw error, email, DNI or object key.

- [x] **Step 4: Register router and run API tests**

Register router in `main.py`. Run:

`cd backend; .venv/Scripts/python -m pytest tests/test_purga_alumnos.py -q`

Expected: PASS.

- [x] **Step 5: Run all backend tests**

Run: `cd backend; .venv/Scripts/python -m pytest -q`

Expected: all backend tests PASS.

- [x] **Step 6: Commit**

```bash
git add backend/app/alumnos/purge_router.py backend/app/main.py backend/tests/test_purga_alumnos.py
git commit -m "feat: expose superadmin purge operations"
```

### Task 4: Superadmin UI, typed-DNI confirmation and purge progress

**Files:**
- Modify: `frontend/src/app/admin/alumnos/admin-alumnos.service.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.spec.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.spec.ts`

**Interfaces:**
- Consumes: Task 3 endpoints and `AuthService.role() === "superadmin"`.
- Produces service methods `solicitarPurga(alumnoId, confirmacionDni)`, `estadoPurga(id)`, `reintentarPurga(id)` and a confirmation/status UI.

- [x] **Step 1: Write failing service and UI tests**

Add:

- service tests for POST request payload and GET/POST operation status routes;
- only superadmin sees **Eliminar definitivamente**; admin/auditor do not;
- clicking delete opens a confirmation requiring exact DNI; wrong/empty input does not send request;
- correct DNI sends the purge request and displays pending status;
- status polling stops on `COMPLETADA` or `REINTENTABLE`;
- completed purge removes student/ficha locally and reports completion;
- retryable status explains the record is still inactive and offers retry;
- retry button only appears for a superadmin and sends the same operation ID.
- after reload, opening purge for a student with an active operation resumes status polling/retry by the recovered operation ID.

- [x] **Step 2: Run tests and verify RED**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/admin-alumnos.service.spec.ts --include src/app/admin/alumnos/alumnos.component.spec.ts --include src/app/admin/users/admin-users.component.spec.ts`

Expected: FAIL because the purge API calls and controls do not exist.

- [x] **Step 3: Implement service and accessible confirmation**

Add the three service calls. Add an inline accessible modal/dialog with typed DNI confirmation (not a one-click browser confirm), operation status, safe generic error text and retry action. Poll operation status using RxJS `timer`/`switchMap` and stop on terminal states. Clear all dialog and timer subscriptions with `takeUntilDestroyed`.

- [x] **Step 4: Add role-specific UI and preserve existing administration**

Render purge controls only for `superadmin`; leave existing admin edit and admin/auditor read actions intact. After `COMPLETADA`, remove the student from the current page and close the detail. For a retryable purge, retain the inactive student in the list until status says complete.

- [x] **Step 5: Run focused and full frontend suites**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/admin-alumnos.service.spec.ts --include src/app/admin/alumnos/alumnos.component.spec.ts --include src/app/admin/users/admin-users.component.spec.ts`

Expected: PASS.

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless`

Expected: all frontend tests PASS.

- [x] **Step 6: Commit**

```bash
git add frontend/src/app/admin/alumnos frontend/src/app/admin/users
git commit -m "feat: add superadmin student purge UI"
```

### Task 5: Configuration, operational runbook and final verification

**Files:**
- Modify: `backend/app/infra/config.py` if final configuration name/default changed.
- Create: `backend/tests/test_config_deploy.py`
- Modify: `docker-compose.dokploy.yml`
- Modify: `infra/.env.example`
- Modify: `README.md`
- Modify: `docs/OPERACION_PRODUCCION.md`

**Interfaces:**
- Consumes: `SUPERADMIN_EMAIL`, Alembic `0009`, API/worker routes.
- Produces documented deployment and recovery procedure for bootstrap, purge and retry.

- [x] **Step 1: Wire `SUPERADMIN_EMAIL`**

Pass `${SUPERADMIN_EMAIL-cpereyra@face.unt.edu.ar}` to the API environment in `docker-compose.dokploy.yml` (unset uses the default; explicitly empty remains empty and disables bootstrap); add `SUPERADMIN_EMAIL=cpereyra@face.unt.edu.ar` to `infra/.env.example`. The worker does not need this setting unless its task uses role checks; keep the backend `Settings` default identical.

- [x] **Step 2: Document the superadmin and destructive operation**

Document that the first superadmin is provisioned from `SUPERADMIN_EMAIL`, signs in with its verified Google account, cannot be granted from normal user management, and has the only purge permission. Explain the exact-DNI confirmation, all data/PDFs deleted, retained operation audit record, retryable failure state, and recovery steps. Warn to test in non-production before enabling.

- [x] **Step 3: Verify no unintended delete route or role grant**

Run:

`git grep -n -E 'DELETE /alumnos|require_roles\("superadmin"\)|SUPERADMIN_EMAIL|purga' -- backend/app frontend/src docker-compose.dokploy.yml infra/.env.example`

Expected: the only permanent student deletion entry point is the superadmin purge router; normal admin user creation remains limited to `admin|auditor`.

- [x] **Step 4: Run full test/build/migration verification**

Run: `cd backend; .venv/Scripts/python -m pytest -q`

Expected: all backend tests PASS.

Run: `cd backend; .venv/Scripts/python -m alembic heads`

Expected: exactly `0009 (head)`.

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless`

Expected: all frontend tests PASS.

Run: `cd frontend; npm run build`

Expected: build succeeds without Angular errors or budget warnings exceeding configured limits.

Run: `git diff --check`

Expected: no output.

- [x] **Step 5: Review exact destructive SQL and storage order**

Confirm versioned MinIO tests prove every version/delete marker is removed before DB deletion begins; all FK descendants are removed in dependency order; broker failures cannot reset a worker's `PROCESANDO` claim; terminal operation contains no `alumno_id`, DNI, student email, object key or raw exception; audit actor remains.

- [x] **Step 6: Commit**

```bash
git add backend/app/infra/config.py docker-compose.dokploy.yml infra/.env.example README.md docs/OPERACION_PRODUCCION.md
git commit -m "docs: configure superadmin student purge"
```

- [ ] **Step 7: Human-only production setup**

In Dokploy, set `SUPERADMIN_EMAIL=cpereyra@face.unt.edu.ar`, verify this Google identity, deploy API/worker/frontend, verify the startup-created account has only `superadmin`, and perform a purge rehearsal only with a designated disposable alumno and test PDFs. Never run a purge test against a real student.

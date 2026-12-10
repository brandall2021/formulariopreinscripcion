# Acceso exclusivo con Google y padrón de alumnos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminar completamente el acceso administrativo por contraseña y ofrecer un padrón paginado de alumnos con alta, edición, desactivación y reactivación sin borrar historial.

**Architecture:** Google Identity Services será la única entrada administrativa; se conservará la columna histórica de hash, pero ningún flujo la utilizará. El backend ampliará `/alumnos` con paginación y CRUD lógico, mientras Angular separará el formulario reutilizable del listado y conservará las fichas de solicitudes/notificaciones existentes.

**Tech Stack:** FastAPI, SQLAlchemy, Alembic, PostgreSQL, Angular 20, Reactive Forms, Google Identity Services, pytest, Jasmine/Karma.

**Spec:** `docs/superpowers/specs/2026-12-10-google-unico-padron-alumnos-design.md`

## Global Constraints

- El acceso administrativo será exclusivamente mediante cuentas Google previamente autorizadas.
- No eliminar físicamente alumnos ni datos vinculados.
- `Alumno.activo` será `true` para registros existentes y nuevos.
- Solo `admin` puede crear, modificar, desactivar o reactivar alumnos; `auditor` conserva lectura.
- Un alumno inactivo no puede solicitar un OTP efectivo ni usar un JWT vigente.
- El padrón usa páginas de 25 por defecto, con búsqueda opcional y filtro `todos|activos|inactivos`.
- Se conserva `usuarios.password_hash` nullable e inerte para evitar una migración destructiva.
- No se guardan tokens Google ni secretos en Git.

## Review Focus

- Página fuera de rango o vacía: debe responder una colección vacía y metadatos coherentes, no error 500; cubierto en Task 4.
- DNI con puntos/espacios y correo con mayúsculas: deben normalizarse antes de detectar duplicados; cubierto en Task 4.
- Alumno desactivado con OTP previo o JWT vigente: no debe recuperar acceso; cubierto en Task 3.
- Ediciones parciales no deben borrar campos omitidos ni alterar solicitudes vinculadas; cubierto en Task 4.
- Auditor manipulando directamente los endpoints de mutación: debe recibir `403` aunque la UI oculte botones; cubierto en Task 4.

---

### Task 1: Eliminar autenticación administrativa por contraseña

**Files:**
- Modify: `backend/app/auth/router.py`
- Modify: `backend/app/auth/service.py`
- Modify: `backend/app/auth/cli.py`
- Modify: `backend/app/catalogos/seed.py`
- Modify: `backend/app/auth/users_router.py`
- Modify: `backend/app/main.py`
- Modify: `backend/pyproject.toml`
- Modify: `backend/tests/test_auth.py`
- Modify: `backend/tests/test_admin_users.py`
- Create: `backend/tests/test_auth_google_only.py`

**Interfaces:**
- Preserves: `POST /auth/google`.
- Produces: `POST /auth/admin/login` no registrado (`404`); CLI `crear --email EMAIL --rol admin|auditor` sin contraseña; `UsuarioOut` sin `tiene_password`.

- [ ] **Step 1: Escribir pruebas fallidas del acceso exclusivamente Google**

Crear `test_auth_google_only.py` con:

- `test_login_admin_por_password_no_existe`: `POST /auth/admin/login` devuelve `404`.
- `test_cli_crear_usuario_sin_password`: `cmd_crear` persiste correo normalizado, rol, `password_hash=None` sin leer stdin.
- `test_cli_no_expone_comando_password`: `build_parser().parse_args(["password", ...])` termina con error.
- `test_seed_demo_crea_usuarios_sin_hash`: ambos usuarios demo quedan con `password_hash=None`.

Actualizar `test_admin_users.py` para que `UsuarioOut` no contenga `tiene_password`.

- [ ] **Step 2: Ejecutar las pruebas y verificar RED**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_auth_google_only.py tests/test_admin_users.py -q`

Expected: FAIL porque el endpoint, comandos y hashes todavía existen.

- [ ] **Step 3: Retirar todos los caminos de contraseña**

Eliminar `AdminLogin` y su handler, `authenticate_admin`, Passlib/Bcrypt, `_leer_password`, `cmd_password`, argumentos `--password-stdin` y el rate limit de `/auth/admin/login`. Hacer que CLI, seed y API de usuarios creen `Usuario(..., password_hash=None)`. Retirar `tiene_password` de `UsuarioOut`.

- [ ] **Step 4: Ejecutar pruebas y suite backend**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_auth_google_only.py tests/test_admin_users.py tests/test_auth.py -q`

Expected: PASS.

Run: `cd backend; .venv/Scripts/python -m pytest -q`

Expected: todas las pruebas PASS.

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "feat: require Google for administrative access"
```

### Task 2: Dejar el login y usuarios exclusivamente Google

**Files:**
- Modify: `frontend/src/app/login/admin-login.component.ts`
- Modify: `frontend/src/app/login/admin-login.component.spec.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.spec.ts`

**Interfaces:**
- Consumes: ausencia de `/auth/admin/login` y `UsuarioOut` de Task 1.
- Produces: pantalla administrativa sin formulario email/contraseña; gestión de usuarios muestra método `Google`.

- [ ] **Step 1: Escribir pruebas frontend fallidas**

Cambiar `admin-login.component.spec.ts` para afirmar que:

- existe el botón Google;
- no existen inputs `email` ni `password`;
- el único POST de autenticación es `/auth/google`.

Cambiar `admin-users.component.spec.ts` y sus fixtures para eliminar `tiene_password`, y afirmar que la columna de acceso muestra siempre `Google`.

- [ ] **Step 2: Ejecutar pruebas y verificar RED**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/login/admin-login.component.spec.ts --include src/app/admin/users/admin-users.component.spec.ts`

Expected: FAIL porque todavía se renderiza y ejecuta el formulario local.

- [ ] **Step 3: Simplificar componentes**

Retirar `FormBuilder`, `ReactiveFormsModule`, `form`, `loading` y `submit()` del login. Eliminar `tiene_password` del tipo `AdminUser` y mostrar `Google` sin bifurcación.

- [ ] **Step 4: Ejecutar pruebas y suite frontend**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless`

Expected: todas las pruebas PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/login frontend/src/app/admin/users
git commit -m "feat: show Google-only administrative access"
```

### Task 3: Estado activo del alumno y bloqueo del portal

**Files:**
- Modify: `backend/app/alumnos/models.py`
- Create: `backend/app/infra/migrations/versions/0008_alumnos_activos.py`
- Modify: `backend/app/auth/deps.py`
- Modify: `backend/app/auth/service.py`
- Modify: `backend/tests/test_auth.py`
- Modify: `backend/tests/test_api_authz.py`
- Modify: `backend/tests/test_migraciones.py`

**Interfaces:**
- Produces: `Alumno.activo: bool`; registros existentes migrados a `true`.
- Changes: `request_otp` conserva respuesta no reveladora pero no crea/envía código para correo inactivo; `verify_otp` y `require_roles("alumno")` rechazan alumno inactivo.

- [ ] **Step 1: Escribir pruebas fallidas de migración y bloqueo**

Agregar:

- `test_request_otp_no_envia_a_alumno_inactivo`: sin mensaje ni fila OTP.
- `test_verify_otp_rechaza_alumno_desactivado_aunque_codigo_sea_valido`.
- `test_jwt_alumno_vigente_es_rechazado_si_fue_desactivado`.
- En migraciones, afirmar que `alumnos.activo` es no nullable, tiene default verdadero y existe índice por estado.

- [ ] **Step 2: Ejecutar pruebas y verificar RED**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_auth.py tests/test_api_authz.py tests/test_migraciones.py -q`

Expected: FAIL porque `Alumno.activo` y los controles no existen.

- [ ] **Step 3: Implementar migración y controles**

Crear revisión `0008`, `down_revision="0007"`, columna booleana con `server_default=true` e índice `ix_alumnos_activo`. En OTP normalizar correo, consultar alumno y denegar silenciosamente la solicitud o lanzar `ValueError("acceso no autorizado")` al verificar. En `require_roles`, si el rol efectivo es `alumno`, rechazar solo cuando exista un alumno con ese correo y `activo=False`; correos sin ficha todavía pueden iniciar una preinscripción.

- [ ] **Step 4: Ejecutar pruebas y suite backend**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_auth.py tests/test_api_authz.py tests/test_migraciones.py -q`

Expected: PASS.

Run: `cd backend; .venv/Scripts/python -m pytest -q`

Expected: todas las pruebas PASS.

- [ ] **Step 5: Commit**

```bash
git add backend
git commit -m "feat: deactivate student portal access"
```

### Task 4: API paginada y gestión completa de alumnos

**Files:**
- Modify: `backend/app/alumnos/router.py`
- Modify: `backend/tests/test_alumnos_admin.py`

**Interfaces:**
- Consumes: `Alumno.activo` de Task 3.
- Produces:
  - `AlumnoIn`: `apellido`, `nombres`, `dni`, `email` obligatorios; `fecha_nacimiento`, `celular`, `domicilio`, `discapacidad` opcionales.
  - `AlumnoPage = {items: list[AlumnoFicha], page: int, page_size: int, total: int, pages: int}`.
  - `GET /alumnos?q=&dni=&estado=todos|activos|inactivos&page=1&page_size=25`.
  - `POST /alumnos -> AlumnoFicha` (`201`, admin).
  - `PATCH /alumnos/{id} -> AlumnoFicha` (admin).
  - `POST /alumnos/{id}/desactivar|activar -> AlumnoFicha` (admin).

- [ ] **Step 1: Escribir pruebas fallidas del padrón**

Actualizar `test_alumnos_admin.py` con:

- listado sin búsqueda devuelve página ordenada y metadatos;
- búsqueda y compatibilidad `dni` devuelven `items`;
- filtros activos/inactivos y página fuera de rango;
- límites `page>=1`, `1<=page_size<=100`;
- alta normaliza DNI/correo y devuelve `201`;
- alta/edición rechazan correo o DNI duplicado con `409`;
- PATCH modifica todos los campos permitidos, conserva omitidos y no altera solicitudes;
- desactivar/reactivar conserva solicitudes y devuelve estado;
- auditor recibe `403` en todas las mutaciones;
- `404` para alumno inexistente;
- logs incluyen actor, acción e ID objetivo, nunca token.

- [ ] **Step 2: Ejecutar pruebas y verificar RED**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_alumnos_admin.py -q`

Expected: FAIL por contrato paginado y endpoints inexistentes.

- [ ] **Step 3: Implementar schemas, consultas y mutaciones**

Usar Pydantic `EmailStr`, `Literal` y validadores previos para normalizar. Construir la consulta base con búsqueda/filtro, contar antes de aplicar `offset=(page-1)*page_size`, ordenar por apellido/nombres/ID y devolver `pages=ceil(total/page_size)` (`0` si total es cero). Centralizar duplicados en `_validar_unicidad(db, email, dni, exclude_id=None)`.

Extender `AlumnoPatchIn` a todos los campos opcionales y usar `model_fields_set` para no borrar omitidos. Las mutaciones reciben claims para logs y nunca eliminan filas.

- [ ] **Step 4: Ejecutar pruebas y suite backend**

Run: `cd backend; .venv/Scripts/python -m pytest tests/test_alumnos_admin.py -q`

Expected: PASS.

Run: `cd backend; .venv/Scripts/python -m pytest -q`

Expected: todas las pruebas PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/alumnos/router.py backend/tests/test_alumnos_admin.py
git commit -m "feat: add paginated student administration API"
```

### Task 5: Cliente Angular y formulario reutilizable de alumno

**Files:**
- Modify: `frontend/src/app/admin/alumnos/admin-alumnos.service.ts`
- Create: `frontend/src/app/admin/alumnos/admin-alumnos.service.spec.ts`
- Create: `frontend/src/app/admin/alumnos/alumno-form.component.ts`
- Create: `frontend/src/app/admin/alumnos/alumno-form.component.spec.ts`

**Interfaces:**
- Consumes: API de Task 4.
- Produces:
  - `AlumnoPage`, `AlumnoQuery`, `AlumnoInput` y `AlumnoFicha.activo`.
  - `AdminAlumnosService.listar(query)`, `crear(data)`, `actualizar(id, data)`, `cambiarEstado(id, activo)`.
  - `<app-alumno-form [alumno]="..." (guardar)="..." (cancelar)="...">`.

- [ ] **Step 1: Escribir pruebas fallidas del servicio y formulario**

En `alumno-form.component.spec.ts`, comprobar:

- alta exige apellido, nombres, DNI válido de 6–8 dígitos y email válido;
- edición precarga todos los campos;
- submit emite un `AlumnoInput` normalizado;
- cancelar emite sin guardar;
- discapacidad se maneja como booleano.

Agregar pruebas HTTP del servicio para rutas, query params y payloads exactos.

- [ ] **Step 2: Ejecutar pruebas y verificar RED**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/admin-alumnos.service.spec.ts --include src/app/admin/alumnos/alumno-form.component.spec.ts`

Expected: FAIL porque el formulario y nuevos métodos no existen.

- [ ] **Step 3: Implementar tipos, servicio y formulario**

Crear componente standalone con Reactive Forms y señales de input/output. Normalizar DNI quitando puntos/espacios y correo con `trim().toLowerCase()`. No incluir `activo`, solicitudes ni notificaciones en `AlumnoInput`.

- [ ] **Step 4: Ejecutar pruebas frontend**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/admin-alumnos.service.spec.ts --include src/app/admin/alumnos/alumno-form.component.spec.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/admin/alumnos
git commit -m "feat: add reusable student administration form"
```

### Task 6: Padrón general y acciones en la interfaz

**Files:**
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.spec.ts`

**Interfaces:**
- Consumes: `AdminAlumnosService` y `AlumnoFormComponent` de Task 5.
- Produces: listado inicial, búsqueda, filtro, paginación, alta, edición completa y activar/desactivar.

- [ ] **Step 1: Reescribir pruebas del componente para el nuevo flujo**

Probar:

- carga automática `page=1`, `page_size=25`, `estado=todos`;
- tabla con alumno, estado y acciones;
- búsqueda opcional y filtro reinician página;
- Anterior/Siguiente respetan metadatos;
- página vacía muestra mensaje;
- admin ve y usa Nuevo/Editar/Desactivar/Reactivar;
- confirmación de desactivación y actualización local tras respuesta;
- auditor no ve acciones de mutación;
- ficha expandida conserva solicitudes, notificaciones, reenvío y constancia;
- errores `409` y red muestran mensajes claros.

- [ ] **Step 2: Ejecutar pruebas y verificar RED**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/alumnos.component.spec.ts`

Expected: FAIL porque el componente aún exige búsqueda y usa arrays sin paginación.

- [ ] **Step 3: Implementar padrón y conservar detalle existente**

Importar `AlumnoFormComponent`; reemplazar `resultados` por `pagina`; cargar en inicio. Mantener las secciones de solicitudes/notificaciones en una fila o panel expandible. Usar estados de carga separados para listado, guardado y cambio de estado.

- [ ] **Step 4: Ejecutar suite frontend y build**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless`

Expected: todas las pruebas PASS.

Run: `cd frontend; npm run build`

Expected: build exitoso.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/admin/alumnos
git commit -m "feat: add general student registry interface"
```

### Task 7: Documentación y verificación integral

**Files:**
- Modify: `README.md`
- Modify: `docs/OPERACION_PRODUCCION.md`
- Modify: `docs/superpowers/specs/2026-12-10-google-unico-padron-alumnos-design.md`
- Add: `docs/superpowers/plans/2026-12-10-google-unico-padron-alumnos.md`

**Interfaces:**
- Documents: Google como único acceso; CLI sin contraseña; padrón y baja lógica; migración `0008`.

- [ ] **Step 1: Actualizar documentación**

Eliminar credenciales demo y comandos con contraseña. Documentar configuración obligatoria de `GOOGLE_CLIENT_ID`, alta inicial CLI sin password, gestión normal desde Usuarios, padrón general y efecto de desactivar alumnos.

- [ ] **Step 2: Verificar ausencia de caminos ejecutables de contraseña**

Run: `rg "authenticate_admin|/auth/admin/login|password-stdin|cmd_password|passlib" backend/app frontend/src README.md docs/OPERACION_PRODUCCION.md`

Expected: sin coincidencias.

- [ ] **Step 3: Verificar backend, migración, frontend y build**

Run: `cd backend; .venv/Scripts/python -m pytest -q`

Expected: todas las pruebas PASS.

Run: `cd backend; .venv/Scripts/python -m alembic heads`

Expected: exactamente `0008 (head)`.

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless`

Expected: todas las pruebas PASS.

Run: `cd frontend; npm run build`

Expected: build exitoso.

Run: `git diff --check`

Expected: sin salida.

- [ ] **Step 4: Prueba manual**

Con OAuth configurado: confirmar que no existe formulario local, ingresar con Google, listar/crear/editar/desactivar/reactivar un alumno y verificar que el alumno desactivado no recibe OTP ni accede con token previo.

- [ ] **Step 5: Commit**

```bash
git add README.md docs/OPERACION_PRODUCCION.md docs/superpowers
git commit -m "docs: describe Google-only access and student registry"
```

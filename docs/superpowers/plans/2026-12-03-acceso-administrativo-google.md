# Acceso administrativo con Google Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir que administradores gestionen usuarios autorizados y que estos ingresen mediante Google Identity Services conservando los JWT y roles FACE.

**Architecture:** El backend verifica el ID token de Google contra un único `GOOGLE_CLIENT_ID`, cruza el correo verificado con `usuarios` y emite el JWT FACE existente. Un router administrativo protegido gestiona correo, rol y estado; Angular integra el botón de Google y una sección de usuarios, manteniendo el login por contraseña durante la transición.

**Tech Stack:** FastAPI, SQLAlchemy, Alembic, google-auth, PyJWT, Angular 20, Google Identity Services, Jasmine/Karma, pytest.

**Spec:** `docs/superpowers/specs/2026-12-03-acceso-administrativo-google-design.md`

## Global Constraints

- Solo usuarios locales previamente habilitados y activos pueden ingresar con Google.
- Exigir `email_verified=true`; no confiar en correo ni rol enviados directamente por el navegador.
- Admitir cuentas Gmail y Google Workspace, sin restringir el dominio.
- No persistir ID tokens ni otros tokens de Google.
- Mantener temporalmente el login por contraseña y la CLI existentes.
- Solo el rol `admin` puede listar, crear, activar o desactivar usuarios.
- Impedir que un administrador se desactive a sí mismo desde la API.
- No incluir Client Secrets ni otras credenciales en Git; este flujo solo requiere el OAuth Client ID público.

## Review Focus

- Correo con espacios o mayúsculas: debe normalizarse antes de detectar duplicados o buscar autorización; cubierto en Task 2.
- ID token válido para otro OAuth Client ID: debe rechazarse sin emitir JWT FACE; cubierto en Task 3.
- Cuenta Google verificada pero localmente inexistente o inactiva: debe devolver el mismo error genérico; cubierto en Task 3.
- Usuario Google sin `password_hash`: el login heredado no debe lanzar excepción ni autenticarlo; cubierto en Task 1.
- Administrador intentando desactivarse a sí mismo: debe recibir conflicto y conservar su estado activo; cubierto en Task 2.

---

### Task 1: Modelo compatible con usuarios Google

**Files:**
- Modify: `backend/app/auth/models.py`
- Modify: `backend/app/auth/service.py`
- Create: `backend/app/infra/migrations/versions/0004_usuario_password_opcional.py`
- Modify: `backend/tests/test_auth.py`
- Modify: `backend/tests/test_migraciones.py`

**Interfaces:**
- Produces: `Usuario.password_hash: str | None`; la ausencia de hash identifica una cuenta sin contraseña local.
- Preserves: `authenticate_admin(db: Session, email: str, password: str) -> str`.

- [ ] **Step 1: Escribir pruebas fallidas del modelo y login heredado**

Agregar `test_usuario_google_sin_password_no_autentica_por_clave` a `backend/tests/test_auth.py`: persistir `Usuario(email="google@example.com", password_hash=None, rol="auditor", activo=True)` y comprobar que `authenticate_admin(...)` lanza `ValueError("credenciales inválidas")`, no una excepción de Passlib.

Ampliar `test_migracion_crea_todas_las_tablas` para inspeccionar `usuarios.password_hash` y afirmar `nullable is True`.

- [ ] **Step 2: Ejecutar las pruebas y verificar que fallan**

Run: `backend/.venv/Scripts/python -m pytest backend/tests/test_auth.py::test_usuario_google_sin_password_no_autentica_por_clave backend/tests/test_migraciones.py::test_migracion_crea_todas_las_tablas -q`

Expected: FAIL porque el modelo/esquema todavía exige contraseña y `authenticate_admin` intenta verificar `None`.

- [ ] **Step 3: Hacer opcional la contraseña**

Cambiar `Usuario.password_hash` a `Mapped[str | None]` con `nullable=True`; añadir la migración `0004`, `down_revision="0003"`, que ejecuta `alter_column("usuarios", "password_hash", nullable=True)` y revierte a `nullable=False`. En `authenticate_admin`, rechazar si `user.password_hash is None` antes de llamar a `crypt.verify`.

- [ ] **Step 4: Ejecutar las pruebas y verificar que pasan**

Run: `backend/.venv/Scripts/python -m pytest backend/tests/test_auth.py backend/tests/test_migraciones.py -q`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/auth/models.py backend/app/auth/service.py backend/app/infra/migrations/versions/0004_usuario_password_opcional.py backend/tests/test_auth.py backend/tests/test_migraciones.py
git commit -m "feat: allow passwordless administrative users"
```

### Task 2: API administrativa de usuarios

**Files:**
- Create: `backend/app/auth/users_router.py`
- Modify: `backend/app/main.py`
- Create: `backend/tests/test_admin_users.py`

**Interfaces:**
- Consumes: `Usuario.password_hash: str | None` de Task 1 y `require_roles("admin")`.
- Produces:
  - `GET /admin/usuarios -> list[UsuarioOut]`
  - `POST /admin/usuarios` con `{email: EmailStr, rol: Literal["admin", "auditor"]} -> UsuarioOut` y estado 201.
  - `POST /admin/usuarios/{usuario_id}/activar -> UsuarioOut`
  - `POST /admin/usuarios/{usuario_id}/desactivar -> UsuarioOut`
  - `UsuarioOut = {id: int, email: str, rol: str, activo: bool, tiene_password: bool}`.

- [ ] **Step 1: Escribir pruebas fallidas de autorización y ciclo de gestión**

En `backend/tests/test_admin_users.py`, crear cliente ASGI con override de `get_db` y tokens FACE:

- `test_solo_admin_puede_listar_y_crear_usuarios`: sin token `401`, auditor `403`, admin `200/201`.
- `test_crear_usuario_normaliza_email_y_rechaza_duplicado`: `"  Persona@Gmail.COM "` se guarda como `"persona@gmail.com"`, `rol="auditor"`, `password_hash is None`; repetirlo devuelve `409`.
- `test_crear_usuario_rechaza_rol_desconocido`: `rol="alumno"` devuelve `422`.
- `test_admin_activa_y_desactiva_otro_usuario`: ambos endpoints actualizan y devuelven `activo`.
- `test_admin_no_puede_desactivarse_a_si_mismo`: devuelve `409` y el usuario que coincide con `claims["sub"]` continúa activo.
- `test_usuario_inexistente_devuelve_404`: activar/desactivar un ID inexistente devuelve `404`.
- `test_operaciones_registran_actor_y_usuario_sin_secretos`: con `caplog`, alta y cambio de estado incluyen el correo actor, el ID/correo objetivo y la acción, pero ningún token o contraseña.

- [ ] **Step 2: Ejecutar las pruebas y verificar que fallan**

Run: `backend/.venv/Scripts/python -m pytest backend/tests/test_admin_users.py -q`

Expected: FAIL/404 porque el router todavía no existe.

- [ ] **Step 3: Implementar el router administrativo**

Crear `router = APIRouter(prefix="/admin/usuarios", tags=["admin"], dependencies=[Depends(require_roles("admin"))])`, modelos Pydantic `UsuarioCreate` y `UsuarioOut`, y handlers `listar_usuarios`, `crear_usuario`, `activar_usuario`, `desactivar_usuario`. Usar un `field_validator(mode="before")` para aplicar `strip().lower()` antes de `EmailStr`, ordenar el listado por email, usar `409` para duplicado/autodesactivación y `404` para ID inexistente. En `desactivar_usuario`, recibir `claims: dict = Depends(require_roles("admin"))` para comparar `claims["sub"]`. Registrar actor, acción y objetivo con `logging`, nunca payloads de autenticación.

Registrar el router en `backend/app/main.py`.

- [ ] **Step 4: Ejecutar las pruebas y verificar que pasan**

Run: `backend/.venv/Scripts/python -m pytest backend/tests/test_admin_users.py -q`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/auth/users_router.py backend/app/main.py backend/tests/test_admin_users.py
git commit -m "feat: add administrative user management API"
```

### Task 3: Verificación Google y emisión del JWT FACE

**Files:**
- Modify: `backend/pyproject.toml`
- Modify: `backend/app/infra/config.py`
- Create: `backend/app/auth/google.py`
- Modify: `backend/app/auth/service.py`
- Modify: `backend/app/auth/router.py`
- Modify: `backend/app/main.py`
- Modify: `backend/tests/test_auth.py`
- Create: `backend/tests/test_google_auth_api.py`

**Interfaces:**
- Consumes: `Usuario` local activo de Tasks 1–2.
- Produces:
  - `GoogleIdentity(email: str, email_verified: bool)`.
  - `verify_google_id_token(credential: str, client_id: str) -> GoogleIdentity`.
  - `authenticate_google(db: Session, credential: str, verifier: Callable | None = None) -> str`; cuando sea `None`, resolver `verify_google_id_token` en tiempo de ejecución para permitir dobles de prueba.
  - `POST /auth/google` con `{credential: str} -> {access_token: str, token_type: "bearer"}`.
  - `Settings.google_client_id: str`.

- [ ] **Step 1: Escribir pruebas fallidas del servicio**

Agregar a `backend/tests/test_auth.py`:

- `test_google_auth_emite_jwt_para_usuario_habilitado`: verifier falso devuelve correo verificado con mayúsculas; afirmar `sub` normalizado y rol local.
- `test_google_auth_rechaza_email_no_verificado`.
- `test_google_auth_rechaza_usuario_inexistente_e_inactivo`: ambos casos lanzan el mismo `ValueError("acceso no autorizado")`.
- `test_google_auth_rechaza_audiencia_incorrecta`: el verifier simula el error de validación y no se emite token.

- [ ] **Step 2: Ejecutar las pruebas y verificar que fallan**

Run: `backend/.venv/Scripts/python -m pytest backend/tests/test_auth.py -q`

Expected: FAIL porque no existen `GoogleIdentity` ni `authenticate_google`.

- [ ] **Step 3: Implementar el verificador y servicio**

Añadir `google-auth>=2.35` a dependencias y `google_client_id: str = ""` a `Settings`. En `backend/app/auth/google.py`, envolver `google.oauth2.id_token.verify_oauth2_token` con `google.auth.transport.requests.Request`, pasar `audience=client_id`, aceptar solo emisores de Google y devolver `GoogleIdentity`; convertir cualquier token inválido en `ValueError("credencial de Google inválida")`.

En `authenticate_google`, rechazar configuración vacía, exigir `email_verified`, normalizar el correo, buscar `Usuario` activo con rol `admin` o `auditor` y reutilizar una función privada `_issue_admin_token(email, rol)` para emitir el mismo JWT de ocho horas que el login heredado.

- [ ] **Step 4: Ejecutar las pruebas unitarias y verificar que pasan**

Run: `backend/.venv/Scripts/python -m pytest backend/tests/test_auth.py -q`

Expected: PASS.

- [ ] **Step 5: Probar e implementar el endpoint y rate limit**

En `backend/tests/test_google_auth_api.py`, monkeypatchar `app.auth.service.verify_google_id_token`; comprobar `200` y JWT para usuario autorizado, y `401 {"detail": "acceso no autorizado"}` tanto para token inválido como usuario no habilitado. Implementar `GoogleLogin` y `POST /auth/google` en `router.py`; agregar `"/auth/google": (10, 60)` a `_RATE_LIMITS` en `main.py`.

- [ ] **Step 6: Ejecutar las pruebas de API**

Run: `backend/.venv/Scripts/python -m pytest backend/tests/test_google_auth_api.py -q`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add backend/pyproject.toml backend/app/infra/config.py backend/app/auth/google.py backend/app/auth/service.py backend/app/auth/router.py backend/app/main.py backend/tests/test_auth.py backend/tests/test_google_auth_api.py
git commit -m "feat: authenticate administrative users with Google"
```

### Task 4: Botón Continuar con Google

**Files:**
- Modify: `frontend/src/environments/environment.ts`
- Create: `frontend/src/types/google-identity.d.ts`
- Create: `frontend/src/app/core/google-identity.service.ts`
- Create: `frontend/src/app/core/google-identity.service.spec.ts`
- Modify: `frontend/src/app/login/admin-login.component.ts`
- Create: `frontend/src/app/login/admin-login.component.spec.ts`

**Interfaces:**
- Consumes: `POST /auth/google` de Task 3 y `AuthService.setToken`.
- Produces:
  - `environment.googleClientId: string`.
  - `GoogleIdentityService.renderButton(element: HTMLElement, callback: (credential: string) => void): Promise<void>`.
  - El login envía `{credential}` y navega según el rol del JWT FACE.

- [ ] **Step 1: Escribir pruebas fallidas del cargador de Google**

En `google-identity.service.spec.ts`, simular `window.google.accounts.id` y verificar:

- `initialize` recibe el `googleClientId`.
- `renderButton` se invoca una vez sobre el contenedor.
- la respuesta de Google entrega únicamente `response.credential` al callback.
- con Client ID vacío, la promesa rechaza con error de configuración y no intenta inicializar.

- [ ] **Step 2: Ejecutar la prueba y verificar que falla**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/core/google-identity.service.spec.ts`

Expected: FAIL porque el servicio y los tipos todavía no existen.

- [ ] **Step 3: Implementar la integración encapsulada con GIS**

Declarar los tipos mínimos de `window.google.accounts.id`. Implementar el servicio para cargar una sola vez `https://accounts.google.com/gsi/client`, inicializar con `client_id`, renderizar el botón oficial y propagar errores de carga/configuración sin guardar la credencial.

- [ ] **Step 4: Ejecutar la prueba del servicio**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/core/google-identity.service.spec.ts`

Expected: PASS.

- [ ] **Step 5: Escribir la prueba fallida del componente de login**

En `admin-login.component.spec.ts`, usar dobles de `GoogleIdentityService`, `ApiService`, `AuthService` y `Router`; verificar que:

- renderiza el contenedor y solicita el botón Google;
- al recibir `"google-id-token"` llama `POST /auth/google` con `{credential: "google-id-token"}`;
- guarda `access_token` y navega a `/admin` o `/auditoria`;
- un `401` muestra `Acceso no autorizado.`;
- el formulario heredado de email/contraseña continúa disponible.

- [ ] **Step 6: Ejecutar la prueba y verificar que falla**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/login/admin-login.component.spec.ts`

Expected: FAIL porque el componente aún no integra Google.

- [ ] **Step 7: Actualizar el componente de login**

Implementar `AfterViewInit`, un contenedor `ViewChild` para el botón, `loginGoogle(credential: string)`, estados independientes de carga/error y el envío al endpoint. Mantener `submit()` para la contraseña y reutilizar un método privado que almacena el JWT y decide la ruta.

- [ ] **Step 8: Ejecutar las pruebas del login**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/login/admin-login.component.spec.ts`

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/environments/environment.ts frontend/src/types/google-identity.d.ts frontend/src/app/core/google-identity.service.ts frontend/src/app/core/google-identity.service.spec.ts frontend/src/app/login/admin-login.component.ts frontend/src/app/login/admin-login.component.spec.ts
git commit -m "feat: add Google sign-in to administrative login"
```

### Task 5: Gestión de usuarios en Administración

**Files:**
- Create: `frontend/src/app/admin/users/admin-users.component.ts`
- Create: `frontend/src/app/admin/users/admin-users.component.spec.ts`
- Modify: `frontend/src/app/admin/dashboard/dashboard.component.ts`
- Create: `frontend/src/app/admin/dashboard/dashboard.component.spec.ts`

**Interfaces:**
- Consumes: endpoints `/admin/usuarios` de Task 2.
- Produces:
  - `AdminUser = {id: number, email: string, rol: "admin" | "auditor", activo: boolean, tiene_password: boolean}`.
  - Componente embebible `<app-admin-users>` con listado, alta y activación/desactivación.

- [ ] **Step 1: Escribir pruebas fallidas del componente**

En `admin-users.component.spec.ts`, verificar:

- al iniciar solicita `GET /admin/usuarios`;
- el formulario exige email válido y rol `admin|auditor`;
- al crear envía correo/rol, limpia el formulario y recarga o agrega la respuesta;
- muestra correo, rol, estado y acceso `Google` o `Google + contraseña`;
- activar/desactivar llama el endpoint correcto y actualiza el estado;
- un `409` de duplicado/autodesactivación y un error de red muestran mensajes visibles;
- durante una operación se deshabilita solo la acción correspondiente.

- [ ] **Step 2: Ejecutar la prueba y verificar que falla**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/users/admin-users.component.spec.ts`

Expected: FAIL porque el componente no existe.

- [ ] **Step 3: Implementar el componente de usuarios**

Crear un componente standalone con `ReactiveFormsModule`, formulario de email/rol, tabla o lista responsive y botones de estado. Normalizar solo para presentación inmediata; el backend conserva la autoridad de normalización y validación. Usar `role="status"` y `role="alert"` para resultados y errores.

- [ ] **Step 4: Integrar en el tablero**

Importar `AdminUsersComponent` en `DashboardComponent` y renderizar `<app-admin-users>` después de los indicadores. Actualizar `dashboard.component.spec.ts` para comprobar que la sección `Usuarios` aparece sin alterar la carga de `/reportes/resumen`.

- [ ] **Step 5: Ejecutar las pruebas de Administración**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/users/admin-users.component.spec.ts --include src/app/admin/dashboard/dashboard.component.spec.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/app/admin/users frontend/src/app/admin/dashboard/dashboard.component.ts frontend/src/app/admin/dashboard/dashboard.component.spec.ts
git commit -m "feat: manage authorized users from administration"
```

### Task 6: Configuración, documentación y verificación integral

**Files:**
- Modify: `frontend/Dockerfile`
- Modify: `docker-compose.dokploy.yml`
- Modify: `infra/.env.example`
- Modify: `README.md`
- Modify: `docs/OPERACION_PRODUCCION.md`

**Interfaces:**
- Consumes: `GOOGLE_CLIENT_ID` en backend y `googleClientId` en el build Angular.
- Produces: imagen frontend construida con `ARG GOOGLE_CLIENT_ID`; API configurada con la misma audiencia.

- [ ] **Step 1: Cablear la configuración de build y runtime**

En `frontend/Dockerfile`, añadir `ARG GOOGLE_CLIENT_ID=` y generar:

`environment = { apiUrl: "...", googleClientId: "..." }`.

En `docker-compose.dokploy.yml`, pasar `GOOGLE_CLIENT_ID` al entorno de `api` y a `frontend.build.args`. Añadir `GOOGLE_CLIENT_ID=` a `infra/.env.example`.

- [ ] **Step 2: Validar la configuración Compose**

Run: `docker compose -f docker-compose.dokploy.yml config --quiet`

Expected: exit code 0.

- [ ] **Step 3: Documentar configuración y operación**

En `README.md` y `docs/OPERACION_PRODUCCION.md`, documentar:

- crear un OAuth Client ID de tipo Web en Google Cloud Console;
- registrar exactamente los orígenes frontend local y productivo;
- configurar el mismo `GOOGLE_CLIENT_ID` en API y build frontend;
- no se requiere Client Secret para este flujo;
- crear primero un administrador por CLI, ingresar y luego habilitar usuarios desde Administración;
- mantener la CLI como recuperación y desactivar cuentas desde el panel cuando corresponda.

- [ ] **Step 4: Ejecutar toda la suite backend**

Run: `backend/.venv/Scripts/python -m pytest backend/tests -q`

Expected: todas las pruebas PASS.

- [ ] **Step 5: Ejecutar toda la suite y build frontend**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless`

Expected: todas las pruebas PASS.

Run: `cd frontend; npm run build`

Expected: build exitoso, sin errores TypeScript ni presupuesto excedido.

- [ ] **Step 6: Revisar migración y working tree**

Run: `cd backend; .venv/Scripts/alembic heads`

Expected: exactamente `0004 (head)`.

Run: `git diff --check`

Expected: sin salida.

- [ ] **Step 7: Prueba manual con Google real**

Con un OAuth Client ID de prueba y origen autorizado: crear un usuario desde Administración, ingresar con esa cuenta mediante **Continuar con Google**, confirmar la ruta según rol; repetir con una cuenta no habilitada y comprobar el mensaje genérico. Esta prueba requiere configuración humana externa y no debe bloquear las suites automatizadas.

- [ ] **Step 8: Commit**

```bash
git add frontend/Dockerfile docker-compose.dokploy.yml infra/.env.example README.md docs/OPERACION_PRODUCCION.md docs/superpowers/specs/2026-12-03-acceso-administrativo-google-design.md docs/superpowers/plans/2026-12-03-acceso-administrativo-google.md
git commit -m "docs: configure Google administrative access"
```

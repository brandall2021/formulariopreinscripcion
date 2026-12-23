# FACE — Sistema de preinscripción y auditoría documental

Sistema local/self-hosted para la **preinscripción** de ingresantes y la **auditoría documental** de la Facultad de Ciencias Económicas (FACE) – UNT. Cubre el circuito completo: datos del aspirante, carga de documentos, validación automática, auditoría humana, observaciones, subsanación, reauditoría, notificaciones y reportes.

> Estado actual: implementación funcional en rama `implementacion`, verificada localmente y desplegada en Dokploy. Antes de producción faltan confirmaciones de negocio, hardening de seguridad/operación y configuración SMTP real (ver [Lo que falta](#lo-que-falta)).

## Alcance

**Incluye**
- Portal de preinscripción: datos personales, carrera, tipo de ingresante, borrador y confirmación.
- Generación de número `FACE-AAAA-NNNNN` al confirmar la solicitud.
- Carga documental con validación de MIME (`application/pdf`, `image/jpeg`, `image/png`), tamaño máximo `10485760` bytes (10 MB), SHA-256 y versionado.
- URLs prefirmadas MinIO: subida 900 s, descarga 300 s.
- Validación automática por worker (Celery/Redis) y decisión final humana por auditor.
- Observaciones documentadas, subsanación por el alumno y reauditoría.
- Notificaciones por correo e idempotencia; WhatsApp simulado (sin integración real).
- Panel de auditoría, dashboard administrativo y reportes.
- El estudiante no elige la convocatoria: el sistema usa la convocatoria activa.
  En ella elige un único bloque de su carrera, con sus materias y horarios.
  Administración puede agregar cupo acumulativo cada día y consultar ocupación.
- Acceso alumno por OTP de correo (sin cuenta institucional).

**Fuera de alcance**
- Inscripción administrativa definitiva.
- Integración SIU Guaraní.
- OCR/IA sobre documentos.
- WhatsApp Business Cloud API real.
- Borrado automático de documentos.

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | Angular 20, TypeScript, Nginx |
| Backend | FastAPI, SQLAlchemy, Alembic, Pydantic |
| Workers | Celery + Redis |
| Base de datos | PostgreSQL 16 |
| Objetos | MinIO (S3 compatible) |
| Correo local/dev | Mailpit |
| Correo productivo | SMTP configurable (Gmail/SMTP institucional; preparado en código) |
| Infra local | Docker Compose |
| Despliegue | Dokploy + Traefik + red `dokploy-network` |

## Estructura del repositorio

```text
.
├── backend/                  # FastAPI, modelos, servicios, migraciones, tests
├── frontend/                 # Angular 20
├── infra/                    # docker-compose local, .env.example, scripts
├── worker/                   # tareas Celery (validación/notificaciones)
├── docs/superpowers/         # spec y plan aprobados
├── docker-compose.dokploy.yml# compose para despliegue en Dokploy
└── README.md
```

Documentos de referencia:
- Spec: `docs/superpowers/specs/2026-11-24-sistema-preinscripciones-face-design.md`
- Plan: `docs/superpowers/plans/2026-11-24-sistema-preinscripciones-face.md`
- Spec de superadmin/purga: `docs/superpowers/specs/2026-12-10-superadmin-purga-alumnos-design.md`
- Plan de superadmin/purga: `docs/superpowers/plans/2026-12-10-superadmin-purga-alumnos.md`

## Ejecución local

### Flujo de bloques y cupos

La administración activa una convocatoria, configura bloques por carrera con
materias, días, horarios y cupo inicial, y revisa la ocupación. Cada aumento
diario se registra como un incremento acumulativo con una clave de idempotencia;
un reintento no duplica el cupo.

### 1) Requisitos

- Docker / Docker Compose
- Python 3.12+ (recomendado usar `backend/.venv`)
- Node 20+

### 2) Infraestructura

```bash
cp infra/.env.example infra/.env
docker compose -f infra/docker-compose.yml up -d
```

Servicios locales típicos: PostgreSQL, PostgreSQL de test, MinIO, Redis, Mailpit, API, worker y frontend (según compose).

### 3) Backend

```bash
cd backend
python -m venv .venv
.venv/bin/pip install -e '.[dev]'
.venv/bin/pytest -q
```

> Usar siempre `backend/.venv/bin/pytest` para correr tests del backend.

### 4) Frontend

```bash
cd frontend
npm ci
npm run build
CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless
```

### 5) Usuarios demo locales

| Email | Rol |
|---|---|
| `auditor@face.unt.edu.ar` | auditor |
| `admin@face.unt.edu.ar` | admin |

No tienen acceso local: deben corresponder a cuentas Google y
`GOOGLE_CLIENT_ID` debe estar configurado. **No usar en producción.**

## Variables de entorno

Base: `infra/.env.example`.

| Variable | Descripción | Ejemplo/local |
|---|---|---|
| `DATABASE_URL` | BD principal | `postgresql+psycopg://face:face@localhost:5432/face` |
| `TEST_DATABASE_URL` | BD de tests | `postgresql+psycopg://face:face@localhost:5433/face_test` |
| `MINIO_ENDPOINT` | Endpoint interno MinIO | `minio:9000` / `localhost:9000` |
| `MINIO_PUBLIC_ENDPOINT` | Endpoint público para URLs prefirmadas | `localhost:9000` o dominio público |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` | Credenciales MinIO | secret |
| `MINIO_BUCKET` | Bucket de documentos | `face-documentos` |
| `REDIS_URL` | Redis/Celery | `redis://localhost:6379/0` |
| `SMTP_HOST` / `SMTP_PORT` | SMTP | Mailpit local: `localhost:1025` |
| `SMTP_USER` / `SMTP_PASSWORD` | Auth SMTP (Gmail/App Password) | vacío en local |
| `SMTP_FROM` | Remitente | `preinscripcion@face.unt.edu.ar` |
| `SMTP_TLS` / `SMTP_SSL` | Seguridad SMTP | Gmail: `TLS=true`, `SSL=false` |
| `SECRET_KEY` | Secreto JWT/app | valor largo aleatorio |
| `GOOGLE_CLIENT_ID` | OAuth Client ID Web usado por API y frontend para el acceso administrativo con Google | `123456.apps.googleusercontent.com` |
| `SUPERADMIN_EMAIL` | Cuenta Google verificada que recibe el rol superadmin al iniciar la API; vacío deshabilita la purga | `cpereyra@face.unt.edu.ar` |
| `OTP_TTL_SECONDS` | Vigencia OTP | `600` |
| `OTP_MAX_INTENTOS` | Intentos OTP | `5` |
| `UPLOAD_URL_TTL` | Presigned PUT | `900` |
| `DOWNLOAD_URL_TTL` | Presigned GET | `300` |
| `CORS_ORIGINS` | Orígenes permitidos API | `https://dominio-frontend` |
| `SEED_DEMO` | Carga catálogos/usuarios demo al iniciar | `true` en demo, `false` en producción |
| `EXPOSE_DOCS` | Publica `/docs` y `/openapi.json` | `false` en producción |

## Despliegue en Dokploy

El despliegue actual usa `docker-compose.dokploy.yml` como compose de la app en Dokploy, reutilizando servicios existentes en `dokploy-network`.

### Servicios FACE

- `api`: FastAPI + migraciones Alembic al iniciar.
- `worker`: Celery.
- `frontend`: Angular compilado servido por Nginx.

### Recursos externos reutilizados (dedicados a FACE)

- PostgreSQL existente en Dokploy: BD `face_preinscripciones`, usuario dedicado.
- MinIO existente en Dokploy: bucket `face-preinscripciones`, usuario/policy dedicados.
- Redis existente en Dokploy: DB dedicada para Celery.
- Traefik/Dokploy para dominios y TLS.

### Dominios actuales (sslip.io)

- Frontend: `http://face-6bf2d3-200-58-102-223.sslip.io/`
- API: `http://face-api-6bf2d3-200-58-102-223.sslip.io/health`
- Mailpit público: deshabilitado en Dokploy (se recomienda no exponerlo).

> En Dokploy se activó HTTPS/Let’s Encrypt para frontend y API. La emisión efectiva depende de que el dominio público resuelva correctamente y Let’s Encrypt pueda validar el challenge. Para `sslip.io` puede requerir ajuste DNS/certificado según el entorno.

### SMTP / correo real

Mailpit era solo para desarrollo local. Para correo real el backend soporta SMTP con login, STARTTLS o SSL implícito:

1. Obtener credenciales SMTP del proveedor (Gmail requiere **App Password** con 2FA).
2. Cargar en el entorno del compose de Dokploy:
   ```env
   # Puerto 587 (STARTTLS)
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=cuenta@gmail.com
   SMTP_PASSWORD=app-password
   SMTP_FROM=cuenta@gmail.com
   SMTP_TLS=true
   SMTP_SSL=false
   ```
   Para **puerto 465** usar SSL implícito: `SMTP_SSL=true` y `SMTP_TLS=false`.
3. Redeployar el compose y probar `POST /auth/request-otp`.

> Verificado en el deploy actual: el proveedor configurado usa puerto 465 con `SMTP_SSL=true`; el OTP respondió `202` y la notificación de aprobación quedó `ENVIADA`.

No commitear credenciales SMTP. Cargarlas solo en el Environment de Dokploy o en un archivo local con `chmod 600` fuera del repo.

### Gestión de usuarios admin/auditor

Los usuarios habilitados desde **Administración → Usuarios** pueden ingresar
con **Continuar con Google**. Google comprueba la identidad y FACE conserva la
decisión de acceso, el estado y el rol (`admin` o `auditor`). Una cuenta Google
que no figure activa en FACE no puede ingresar.

#### Configuración de Google Identity Services

1. En Google Cloud Console, crear o seleccionar un proyecto y configurar la
   pantalla de consentimiento.
2. En **APIs y servicios → Credenciales**, crear un **ID de cliente OAuth 2.0**
   de tipo **Aplicación web**.
3. Agregar en **Orígenes autorizados de JavaScript** cada origen frontend
   exacto, sin rutas:
   - local: `http://localhost:4200`;
   - producción: `https://<dominio-frontend>`.
4. Configurar el mismo valor público en backend y frontend:
   ```env
   GOOGLE_CLIENT_ID=123456.apps.googleusercontent.com
   ```
   - La API lo recibe como variable de entorno.
   - El frontend lo recibe como argumento de build `GOOGLE_CLIENT_ID`; el
     `docker-compose.dokploy.yml` conecta ambos usos con la misma variable.
   - Para desarrollo sin Docker, copiar el valor en
     `frontend/src/environments/environment.ts`.
5. Redeployar tanto `api` como `frontend`; cambiar solo la variable de la API no
   actualiza un frontend ya compilado.

Este es el **único acceso administrativo**. El sistema no publica un endpoint
de usuario/clave. Usa únicamente ID tokens: **no requiere Client Secret** ni
acceso a Gmail, Drive u otras APIs. El OAuth Client ID es público; los secretos
restantes deben mantenerse fuera de Git.

#### Alta inicial y recuperación

La API provisiona automáticamente la cuenta superadmin configurada en
`SUPERADMIN_EMAIL` al iniciar, aunque `SEED_DEMO=false`. La persona debe ingresar
con Google usando exactamente ese correo verificado. No se puede crear,
promover ni desactivar esa cuenta desde la CLI ni desde **Administración →
Usuarios**; hereda los permisos de admin y es la única que puede purgar. Para
transferir el rol se cambia `SUPERADMIN_EMAIL`. Después del primer acceso, las
cuentas ordinarias `admin` y `auditor` se habilitan desde la interfaz o la CLI:

```bash
# Listar
docker exec face-preinscripciones-6bf2d3-fhxt9q-api-1 python -m app.auth.cli listar

# Crear una cuenta autorizada para Google
docker exec face-preinscripciones-6bf2d3-fhxt9q-api-1 \
  python -m app.auth.cli crear --email auditora@face.unt.edu.ar --rol auditor

# Desactivar un usuario demo
docker exec face-preinscripciones-6bf2d3-fhxt9q-api-1 \
  python -m app.auth.cli desactivar --email auditor@face.unt.edu.ar

# Reactivar
docker exec face-preinscripciones-6bf2d3-fhxt9q-api-1 \
  python -m app.auth.cli activar --email auditor@face.unt.edu.ar
```

En producción, configurar y verificar primero el correo de superadmin; luego
crear las cuentas administrativas ordinarias y desactivar las cuentas demo o
poner `SEED_DEMO=false`.

### Padrón general de alumnos

**Administración → Alumnos** carga el listado general con búsqueda, filtro por
estado y páginas de 25 registros. Admin y superadmin pueden:

- crear alumnos sin generar una solicitud;
- modificar apellido, nombres, DNI, nacimiento, correo, celular, domicilio y
  discapacidad;
- desactivar o reactivar alumnos.

La baja es lógica: solicitudes, documentos, auditorías, notificaciones e
historial permanecen intactos. Un alumno desactivado sigue visible para el
personal, pero no recibe nuevos códigos OTP ni puede continuar usando un token
anterior. Los auditores pueden consultar el padrón y las fichas, sin
modificarlas.

### Purga definitiva de alumnos

La acción **Eliminar definitivamente** aparece únicamente para superadmin en
**Administración → Alumnos**. Pide escribir el DNI completo y elimina de forma
irreversible el alumno, solicitudes, consentimientos, OTP asociados a su correo,
auditorías, observaciones, historiales, notificaciones y todos los PDFs de todas
las versiones, incluso documentos reemplazados y versiones/borradores de
eliminación del bucket MinIO versionado. Admin y auditor no pueden llamar la API
de purga ni reintentar operaciones.

La operación se procesa en segundo plano: MinIO se borra antes que PostgreSQL.
El estado solo llega a `COMPLETADA` tras completar ambos sistemas; ante fallas,
el alumno queda inactivo y la operación pasa a `REINTENTABLE`. El registro
operativo conserva actor, intentos, estado y fechas; al completarse no conserva
ID, DNI ni correo del alumno, claves de objetos ni errores crudos.

Antes de habilitarlo:

1. Configurar `SUPERADMIN_EMAIL` en Dokploy y verificar que esa dirección de Google
   pertenece a la persona autorizada.
2. Desplegar API, worker y frontend con migración Alembic `0009`.
3. Confirmar el primer acceso Google y que la cuenta local quedó activa con rol
   `superadmin`; `SEED_DEMO=false` no impide este bootstrap.
4. Ensayar flujo y reintento en un entorno no productivo con alumnos y PDFs
   desechables.
5. En producción, ensayar solo con un alumno expresamente designado como
   descartable y archivos de prueba. Nunca probar con un alumno real.

Cuando la UI muestre `REINTENTABLE`, confirmar que los servicios MinIO/Redis/
worker estén recuperados y usar **Reintentar purga**. Si una operación permanece
`PROCESANDO` después de una caída del worker, verificar primero en Celery/Redis
que ese trabajo ya no esté activo; no editar claves ni borrar registros a mano.
La recuperación manual de un `PROCESANDO` está detallada en
`docs/OPERACION_PRODUCCION.md`. Nunca marcar manualmente una operación como
`COMPLETADA`. Si se recarga la página, al volver a abrir **Eliminar
definitivamente** la interfaz consulta la operación activa existente y permite
continuar el seguimiento/reintento sin crear otra.

## Verificación

Comandos usados en el proyecto:

```bash
# Backend
cd backend && .venv/bin/pytest -q

# Frontend
cd frontend && CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless
cd frontend && npm run build

# Compose
docker compose -f infra/docker-compose.yml config --quiet
```

Verificación del cambio de superadmin y purga (2026-12-10): backend **228 passed**, frontend **101 passed** y `npm run build` OK. La purga se probó con PostgreSQL de test y MinIO fake, incluido un bucket versionado; no se ejecutó contra datos reales.

## Lo que falta

### Estado verificado (2026-11-25)

- Backend: **49 passed** (`pytest -q`), incluyendo pruebas de autorización API y readiness.
- Frontend: `npm run build` OK.
- E2E sobre el deploy Dokploy: OTP alumno → borrador → 6 documentos a MinIO → confirmación (`FACE-2026-00001`) → validación worker → auditoría completa → `DOCUMENTACION_APROBADA` → notificación `ENVIADA`.
- Auth: alumno por OTP; admin/auditor por JWT. El backend deriva la identidad del auditor desde el token y ya no confía en `auditor_id` enviado por el cliente.
- SMTP real verificado: `POST /auth/request-otp` respondió `202` y la notificación de aprobación quedó `ENVIADA`.

### Bloqueantes antes de producción (requieren acción humana/FACE)

- [ ] **Confirmaciones de negocio FACE (spec §7)**: carreras, tipos de ingresante, requisitos por convocatoria, importes y fechas reales, política de conservación documental y número de WhatsApp habilitado.
- [ ] **Rotar secretos expuestos en chat**: token de GitHub y API key de Dokploy deben revocarse/rotarse en sus consolas.
- [ ] **Credenciales demo**: crear cuentas reales con la CLI, verificar acceso y luego desactivar `auditor@face.unt.edu.ar` / `admin@face.unt.edu.ar` (o `SEED_DEMO=false`).
- [ ] **Dominios y HTTPS definitivos**: reemplazar `sslip.io` por dominios institucionales FACE, configurar DNS y validar Let’s Encrypt + redirección HTTP→HTTPS.
- [ ] **Backups con restauración probada**: PostgreSQL y MinIO (ver `docs/OPERACION_PRODUCCION.md`).
- [ ] **Monitoreo y alertas**: API, worker Celery, cola, SMTP, MinIO, PostgreSQL, disco y logs centralizados.
- [ ] **Antivirus y retención**: escaneo de archivos y política de conservación/borrado (Ley 25.326 para datos sensibles/discapacidad).

### Operación y seguridad

- [x] Headers de seguridad, HSTS en HTTPS y rate limit básico en endpoints de auth.
- [x] Docs OpenAPI deshabilitables (`EXPOSE_DOCS=false`).
- [x] Seed demo deshabilitable (`SEED_DEMO=false`).
- [x] Autorización por rol/ownership en solicitudes, documentos, auditoría y reportes.
- [x] CLI de usuarios admin/auditor.
- [ ] Rate limiting distribuido en Traefik/WAF si se escala a más de una instancia (el actual es en memoria por proceso).
- [ ] Gestión de secretos en gestor dedicado; revisar historial/logs de despliegue por tokens embebidos.

### Funcional/producto

- [ ] **WhatsApp real**: reemplazar simulación por WhatsApp Business Cloud API, manteniendo evento/idempotencia.
- [ ] **Integración SIU Guaraní**: fuera del MVP actual; definir contrato y alcance.
- [ ] **OCR/IA**: no implementado por decisión de alcance.
- [ ] **Datos seed definitivos**: reemplazar carreras/tipos/requisitos demo por los oficiales de FACE.
- [ ] **UX/E2E de navegador**: probar manualmente en el navegador sobre el dominio final (OTP alumno, auditor, admin, subsanación y expiración de token).

Ver runbook operativo: `docs/OPERACION_PRODUCCION.md`.

## Seguridad

- No pegar tokens, API keys o contraseñas en issues, chats o commits.
- Rotar inmediatamente cualquier secreto expuesto.
- Usar App Password de Gmail; no contraseña principal.
- No exponer Mailpit en producción.
- Limitar acceso a reportes/admin por rol y red.

## Licencia / propiedad

Uso interno FACE/UNT. Definir licencia y política de distribución antes de publicar el repositorio.

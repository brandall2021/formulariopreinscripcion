# Operación y producción — FACE Preinscripción

Este documento resume lo que falta para pasar de demo a producción y los pasos operativos.

## 1. Bloqueantes externos (requieren acción humana/FACE)

## 1 bis. Convocatorias, bloques y cupos

1. Crear la convocatoria, revisar fechas y activarla solo cuando el catálogo
   de carreras esté listo.
2. Configurar para cada carrera sus bloques, materias y horarios; verificar que
   el bloque esté activo y tenga cupo inicial.
3. El estudiante no elige convocatoria y solo puede seleccionar un bloque de su
   carrera. Consultar ocupación antes de abrir y durante la inscripción.
4. Registrar cada adición diaria de cupo con fecha y clave de idempotencia.
   Reintentar una solicitud con la misma clave es seguro; no editar cupos
   directamente en la base.

No incluir secretos, credenciales ni tokens en catálogos, seed, exportaciones o
documentación. Mantenerlos únicamente en el gestor de secretos/Environment.

- **SMTP real**: configurar en Dokploy Environment del compose `face-preinscripciones-6bf2d3-fhxt9q`:
  - `SMTP_HOST=smtp.gmail.com`
  - `SMTP_PORT=587`
  - `SMTP_USER=<cuenta>`
  - `SMTP_PASSWORD=<app-password>`
  - `SMTP_FROM=<cuenta>`
  - `SMTP_TLS=true`
  - `SMTP_SSL=false`
  Luego redeploy y probar OTP/notificación.
- **Rotar secretos expuestos**: revocar/rotar token GitHub y API key Dokploy que fueron compartidos en chat; revisar logs de deploy.
- **Cuenta superadmin y usuarios demo**: definir `SUPERADMIN_EMAIL=cpereyra@face.unt.edu.ar` (o el correo autorizado) en Dokploy. Si la variable no está definida, Compose usa ese valor; si se define vacía, se deshabilita el bootstrap. La API crea/activa la cuenta configurada con rol `superadmin` al iniciar, incluso con `SEED_DEMO=false`; la persona debe usar ese correo Google verificado. No crear ni elevar esa cuenta con CLI/UI. Crear las cuentas ordinarias `admin`/`auditor` y desactivar las demos o usar `SEED_DEMO=false`:
  ```bash
  docker exec face-preinscripciones-6bf2d3-fhxt9q-api-1 \
    python -m app.auth.cli crear --email administradora@face.unt.edu.ar --rol admin
  docker exec face-preinscripciones-6bf2d3-fhxt9q-api-1 \
    python -m app.auth.cli desactivar --email auditor@face.unt.edu.ar
  docker exec face-preinscripciones-6bf2d3-fhxt9q-api-1 \
    python -m app.auth.cli activar --email auditor@face.unt.edu.ar
  ```
  Verificar primero el acceso superadmin y las cuentas reales antes de desactivar las demo para no perder acceso.
- **Acceso administrativo con Google**:
  1. Crear en Google Cloud Console un OAuth Client ID de tipo **Aplicación web**.
  2. Registrar los orígenes JavaScript exactos del frontend local y productivo,
     por ejemplo `http://localhost:4200` y `https://<dominio-frontend>`.
  3. Definir en Dokploy Environment:
     ```env
     GOOGLE_CLIENT_ID=123456.apps.googleusercontent.com
     ```
  4. Redeployar `api` y `frontend`; ambos deben usar el mismo Client ID.
  5. Configurar `SUPERADMIN_EMAIL`, ingresar con esa cuenta y habilitar desde
     **Administración → Usuarios** los correos ordinarios con rol `admin` o
     `auditor`.
  6. Probar una cuenta habilitada, una no habilitada y una desactivada antes de
     retirar las credenciales demo.

  No existe acceso administrativo por usuario/clave. No se requiere Client
  Secret: FACE solo verifica ID tokens y no solicita acceso a Gmail, Drive ni
  otras APIs. La CLI debe conservarse como recuperación.
- **Habilitación y ensayo de purga**: antes de dar acceso, confirmar la cuenta
  configurada en `SUPERADMIN_EMAIL` y completar el checklist de seguridad de
  abajo. Ensayar primero en un entorno no productivo con archivos descartables.
  No ejecutar pruebas de purga contra un alumno real.
- **Dominios oficiales FACE**: reemplazar `sslip.io` por dominios institucionales, configurar DNS, habilitar Let’s Encrypt/Traefik y forzar HTTPS.
- **Datos oficiales FACE §7**: carreras, tipos de ingresante, requisitos por convocatoria, importes/fechas reales, política de conservación, número WhatsApp habilitado.

## 2. Hardening ya implementado en código

- CORS configurable por `CORS_ORIGINS`.
- Headers de seguridad básicos: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS en HTTPS.
- Rate limit en memoria para `/auth/request-otp`, `/auth/verify-otp` y `/auth/google` (si se escala a más de una instancia, complementar en Traefik/WAF).
- El backend deriva la identidad del auditor del token JWT; ignora `auditor_id` enviado por el cliente.
- `/documentos/{version_id}/validar` exige rol auditor/admin.
- Docs OpenAPI deshabilitables con `EXPOSE_DOCS=false`.
- Seed demo deshabilitable con `SEED_DEMO=false`.
- Cuenta superadmin inicializada por `SUPERADMIN_EMAIL`; las rutas de purga exigen el rol y la identidad configurados.
- SMTP configurable con TLS/SSL/login para Gmail/SMTP institucional.

### Purga definitiva de alumnos

La purga es una acción irreversible, disponible solo desde el padrón para
superadmin. Exige escribir el DNI completo. Antes de habilitar la acción, comprobar
que `SUPERADMIN_EMAIL` apunta a la identidad Google institucional correcta, que
esa persona puede iniciar sesión y que API, worker, Redis, PostgreSQL y MinIO
están listos. Alembic `0009` crea la tabla operativa al desplegar la API. La
policy MinIO de la API debe permitir `s3:ListBucketVersions` en el bucket y
`s3:DeleteObjectVersion` sobre sus objetos, además de los permisos habituales de
lectura/escritura/borrado; limitarla al bucket de FACE.

La operación Celery borra primero en MinIO todas las claves de todas las
versiones lógicas; en buckets versionados elimina cada versión física y cada
delete marker. Solo después elimina, en una transacción PostgreSQL, los registros
relacionados. `COMPLETADA` significa que ambos pasos finalizaron. Si falla el
almacenamiento, la base o el broker, no se informa éxito: el alumno queda
inactivo y el estado es `REINTENTABLE`. Los objetos ya borrados se aceptan como
ausentes en un nuevo intento. La operación completada conserva actor, intentos,
estado y fechas; no conserva `alumno_id`, DNI, correo del alumno, claves MinIO ni
el error crudo.

#### Recuperación normal

1. En **Administración → Alumnos**, revisar el mensaje/estado de la operación.
2. Si está `REINTENTABLE`, revisar y recuperar primero Redis, worker y MinIO.
3. Usar **Reintentar purga**. La API reencola la misma operación solo desde ese
   estado; las operaciones pendientes, en curso o completadas no se reintentan
   desde la UI.
4. Esperar `COMPLETADA` antes de considerar eliminado el registro.

Un fallo del broker al solicitar o reintentar queda registrado como
`REINTENTABLE`, sin mostrar el mensaje técnico. La operación se recupera desde
la misma interfaz. Tras recargar la página, **Eliminar definitivamente**
consulta primero si el alumno ya tiene una operación activa; puede continuarse
el seguimiento o reintentarse con el mismo UUID. La ruta de consulta es
`GET /admin/alumnos/{alumno_id}/eliminacion-activa`.

#### Recuperar una operación `PROCESANDO` tras caída del worker

No cambiar el estado mientras exista un worker que pueda estar ejecutando esa
operación. Comprobar todos los workers (por ejemplo,
`celery -A app.infra.celery_app:celery_app inspect active`) y revisar los logs
con el UUID de operación. No se requiere ni se debe consultar el DNI/correo del
alumno.

Solo cuando el trabajo ya no esté activo en ningún worker, una persona operadora
autorizada puede cambiar esa operación a `REINTENTABLE` y usar luego el botón
**Reintentar purga**. Sustituir `<UUID>` por el ID entregado por la API:

```sql
BEGIN;
UPDATE eliminaciones_alumnos
SET estado = 'REINTENTABLE',
    ultimo_error_code = 'WORKER_RECOVERY',
    updated_at = now()
WHERE id = '<UUID>'
  AND estado = 'PROCESANDO';
-- Confirmar que el resultado sea UPDATE 1; si no, ejecutar ROLLBACK.
COMMIT;
```

No borrar filas ni objetos manualmente, ni cambiar nunca una operación a
`COMPLETADA` desde SQL. Ante cualquier duda sobre un worker activo, no reencolar:
es preferible mantener la operación en curso hasta verificar su estado.

## 3. Backups (ejecutar y automatizar)

### PostgreSQL

```bash
# Backup
docker exec <postgres-container> pg_dump -U <user> -Fc <db> > /backups/face_$(date +%F_%H%M).dump

# Restore (prueba periódica)
docker exec -i <postgres-container> pg_restore -U <user> -d <db> --clean --if-exists < /backups/face_YYYY-MM-DD_HHMM.dump
```

### MinIO

Usar `mc mirror` o versión/replicación del bucket. Probar restauración de un objeto y verificación de checksum.

### Política
- Retención diaria/semanal/mensual definida por FACE.
- Cifrado en reposo del almacenamiento de backups.
- Prueba de restauración al menos mensual.

## 4. Monitoreo y alertas

- Healthchecks: `/health` (liveness), `/health/ready` (PostgreSQL + Redis + MinIO, responde 503 si algo falla), estado del worker Celery y cola.
- Alertas: 5xx API, worker sin heartbeat, cola atrasada, fallos SMTP, fallos MinIO, disco.
- Logs centralizados y retención definida.

## 5. Seguridad y cumplimiento

- Antivirus/scan de archivos antes de aceptación definitiva o antes de descarga interna según política.
- Ley 25.326: minimizar datos, controlar acceso a discapacidad, auditoría de accesos, política de privacidad.
- Rate limiting externo en Traefik/WAF además del límite en app.
- Revisar dependencias y parches.

## 6. Checklist antes de abrir a usuarios reales

- [ ] SMTP real probado con OTP y notificación.
- [ ] Secretos rotados y fuera de git/chat.
- [ ] `SEED_DEMO=false` en producción y usuarios reales creados.
- [ ] `GOOGLE_CLIENT_ID` configurado igual en API/frontend y orígenes OAuth autorizados.
- [ ] `SUPERADMIN_EMAIL` configurado, cuenta Google verificada e inicio superadmin confirmado.
- [ ] Acceso Google probado con cuentas habilitada, no habilitada y desactivada.
- [ ] Padrón probado: alta, edición, desactivación/reactivación y conservación de historial.
- [ ] Alumno desactivado sin envío OTP y sin acceso con token anterior.
- [ ] Dominios oficiales + HTTPS válido.
- [ ] Backups automáticos + restore probado.
- [ ] Monitoreo/alertas activos.
- [ ] Antivirus/retención definidos.
- [ ] Catálogos/datos §7 oficiales cargados.
- [ ] E2E en navegador sobre dominio final.

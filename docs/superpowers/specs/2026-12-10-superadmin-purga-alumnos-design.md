# Superadmin y purga definitiva de alumnos

## Intención

Agregar una facultad de superadministrador reservada inicialmente a
`cpereyra@face.unt.edu.ar` para purgar permanentemente un alumno, sus datos
relacionados y todos sus PDF almacenados, sin declarar la purga completada
mientras falle alguno de los sistemas.

## Objetivos

- Añadir el rol `superadmin`, autenticado solamente mediante Google.
- Inicializar la cuenta indicada por `SUPERADMIN_EMAIL`, con valor inicial
  `cpereyra@face.unt.edu.ar`.
- Dar al superadmin las funciones administrativas existentes y reservarle
  exclusivamente la eliminación permanente de alumnos.
- Desde el padrón, permitir solicitar la eliminación tras confirmar escribiendo
  el DNI exacto del alumno.
- Borrar objetos MinIO de todas las versiones documentales y los registros
  PostgreSQL del alumno, solicitudes, consentimientos, documentos, versiones,
  observaciones, auditorías, historiales, notificaciones y códigos OTP asociados
  al correo del alumno.
- Ejecutar la purga como trabajo de fondo reintentable, mostrar su estado y
  confirmar el éxito solo al completar almacenamiento y base de datos.
- Conservar un registro operativo mínimo de la purga, sin referencias ni datos
  personales del alumno una vez completada.

## Fuera de alcance

- Eliminación individual de solicitudes/documentos desde este control.
- Restaurar una eliminación completada.
- Borrar al administrador superadmin.
- Conservar copias de PDFs o datos personales en papelera o almacenamiento
  secundario.
- Otorgar el rol superadmin desde la UI normal de administración.

## Enfoques considerados

1. **Purga controlada en segundo plano — elegida.** Una operación durable,
   ejecutada por Celery, elimina primero de manera idempotente todos los objetos
   MinIO y después borra el grafo relacional en una transacción. Los fallos se
   reintentan y el estado se consulta desde Administración. Es el enfoque
   aprobado: recupera fallos parciales entre MinIO y PostgreSQL y no informa
   éxito hasta completar ambas partes.
2. **Borrado inmediato dentro de una petición HTTP.** Es más simple, pero puede
   dejar datos incoherentes al agotarse el timeout o fallar una de las dos
   fuentes.
3. **Baja lógica o papelera.** Facilita la recuperación, pero conserva datos y
   PDF; no cumple la eliminación definitiva solicitada.

## Superadmin y asignación

- `SUPERADMIN_EMAIL` se normaliza a minúsculas y espacios exteriores.
- El valor inicial es `cpereyra@face.unt.edu.ar`; puede sustituirse en la
  configuración del entorno sin cambiar código.
- En el arranque se asegura una cuenta local activa para ese correo con rol
  `superadmin`. Google sigue verificando identidad y correo antes de emitir el
  JWT.
- Si ya existe un usuario local con ese correo, se le asigna `superadmin`; la
  contraseña nunca participa en autenticación.
- El rol superadmin hereda acceso a todas las rutas de `admin`; una ruta que
  exige `superadmin` no acepta `admin` ni `auditor`.
- La gestión ordinaria de usuarios no permite crear ni asignar `superadmin`.
- El menú mantiene las funciones administrativas y muestra la acción de purga
  solo a superadmin. El backend vuelve a comprobar rol para cada operación.
- Si `SUPERADMIN_EMAIL` está vacío, la purga queda sin cuentas habilitadas en vez
  de concederse a un usuario genérico.

## Flujo de purga

### Solicitud

1. Superadmin abre una ficha y elige **Eliminar definitivamente**.
2. La confirmación advierte que no hay recuperación y pide escribir el DNI
   completo.
3. El frontend envía `POST /admin/alumnos/{alumno_id}/eliminacion` con
   `{confirmacion_dni}`.
4. El backend valida rol, existencia, alumno activo/inactivo y coincidencia
   normalizada del DNI.
5. En una transacción, desactiva el alumno para cortar OTP/sesiones y crea una
   operación `PENDIENTE`, evitando solicitudes duplicadas de purga.
6. Encola el trabajo Celery y devuelve `202` con el ID de operación. Si el
   broker devuelve error, solo cambia `PENDIENTE` a `REINTENTABLE` con compare-
   and-set; si el worker ya la reclamó, conserva `PROCESANDO`. Nunca informa
   que la purga terminó por un error de cola.

### Trabajo en segundo plano

1. Marca operación `PROCESANDO` e identifica todas las claves
   `DocumentoVersion.object_key` de las solicitudes del alumno.
2. Elimina cada objeto de MinIO, incluidas todas sus versiones físicas y delete
   markers si el bucket tiene versioning habilitado. La operación es idempotente:
   un objeto ya ausente cuenta como eliminado; los errores restantes provocan
   reintentos. La policy del usuario MinIO de la API permite listar versiones y
   eliminarlas (`s3:ListBucketVersions`, `s3:DeleteObjectVersion`).
3. Tras completar el almacenamiento, una transacción PostgreSQL elimina en
   orden: consentimientos y OTP asociados al correo; notificaciones e historiales;
   observaciones; versiones; auditorías; documentos; solicitudes; alumno.
4. Marca operación `COMPLETADA`, borra su `alumno_id` y limpia el detalle técnico
   que pudiera incluir una clave u otro dato personal.
5. Ante error, conserva el alumno desactivado y los registros de BD mientras
   persista algún objeto; marca `REINTENTABLE` con mensaje genérico y permite
   reintentos automáticos. No guarda DNI, correo ni URLs en errores/logs.

Si ya se borraron algunos objetos y luego falla MinIO o PostgreSQL, el reintento
vuelve a procesar las claves: los objetos ausentes son aceptados como éxito.

### Estado y API

- `POST /admin/alumnos/{alumno_id}/eliminacion` → `202 {operacion_id, estado}`.
- `GET /admin/alumnos/{alumno_id}/eliminacion-activa` → operación pendiente,
  en curso o reintentable, sin datos del alumno; permite recuperar el seguimiento
  al volver a abrir el padrón después de recargar. La UI consulta esta ruta antes
  de solicitar otra purga, para reutilizar el UUID existente.
- `GET /admin/alumnos/eliminaciones/{operacion_id}` → estado y fecha; solo
  superadmin.
- Estados: `PENDIENTE`, `PROCESANDO`, `REINTENTABLE`, `COMPLETADA`.
- Tabla operativa `eliminaciones_alumnos`: UUID de operación, `alumno_id`
  nullable, actor administrativo, estado, intentos y timestamps. Al completar,
  `alumno_id=NULL`; no contiene DNI/correo del alumno.

## Frontend

- Para superadmin, mostrar **Eliminar definitivamente** en la ficha del alumno.
- Pedir confirmación tipando el DNI y mostrar claramente que se borrarán
  solicitudes, auditorías, consentimientos, notificaciones y documentos.
- Tras `202`, mostrar indicador de progreso y consultar el estado hasta que sea
  `COMPLETADA` o `REINTENTABLE`.
- Al completar, quitar al alumno del padrón y la ficha; al fallar, explicar que
  los datos siguen desactivados y que el proceso reintentará.
- Usuarios admin y auditor no ven el botón; si manipulan la API reciben `403`.

## Datos, migraciones y almacenamiento

- Añadir migración para `eliminaciones_alumnos` e índices/constraints
  necesarios; no añadir cascadas destructivas globales a claves existentes.
- Añadir `ObjectStore.delete_object(key)` que tolere `NoSuchKey` y propague
  errores de acceso/conectividad.
- Nunca borrar objetos sin primero recopilar y verificar sus claves desde la
  base de datos.
- Borrar todas las versiones documentales, incluso las reemplazadas.
- Mantener el registro de operación completada sin ID de alumno ni datos
  personales; conservar actor/fecha/resultado como constancia administrativa.

## Verificación

- Google auth asigna superadmin solo al correo configurado; otros admin/auditor
  no pueden usar endpoints de purga.
- Tests de confirmación incorrecta del DNI, operación repetida, alumno
  inexistente e identidad no superadmin.
- Tests del worker: varios objetos, objeto ausente, error parcial MinIO,
  reintento y limpieza de relaciones.
- Test que comprueba que MinIO recibe todas las claves antes de eliminar
  PostgreSQL, y que no se declara completado si falla.
- Test de estado y frontend: confirmación DNI, polling, éxito y reintento.
- Suite backend/frontend, build y migración Alembic.
- Prueba manual con archivos de prueba en un bucket no productivo; no borrar
  datos reales durante la verificación.

## Decisiones del implementador

- El estado operacional de purga no guarda DNI ni correo del alumno.
- Al quedar `REINTENTABLE`, el alumno permanece desactivado, pero sus datos y
  archivos aún presentes no se ocultan al superadmin.
- El retry manual, si se implementa, es exclusivo de superadmin y reencola la
  misma operación; no crea una operación paralela.

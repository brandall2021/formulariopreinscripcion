# Editor visual para plantillas de correo

## Objetivo y alcance

En Administración → Plantillas de correo, permitir editar visualmente el cuerpo de las plantillas OBSERVADA, APROBADA y RECHAZADA con negrita, cursiva, listas numeradas y con viñetas, y enlaces. Mantener los botones de variables (`{{alumno_nombre}}`, etc.), la vista previa, el diseño institucional del correo y el texto plano que consumen WhatsApp y los lectores de correo sin HTML. No incluir imágenes, estilos libres, cambios al asunto ni edición de otras notificaciones.

## Decisión

Usar un editor visual con esquema limitado (TipTap: core, StarterKit y Link) en Angular y HTML saneado como representación del formato. Conservar `cuerpo` como texto plano y agregar `cuerpo_html` opcional; no almacenar el documento interno del editor ni reemplazar el formato de los mensajes antiguos.

## Persistencia y contrato

- Migración `0007` en `backend/app/infra/migrations/versions/`: agregar `cuerpo_html TEXT NULL` tanto a `plantillas_email` como a `notificaciones`. Los registros históricos permanecen sin HTML. El downgrade elimina solo las columnas nuevas; no modifica `cuerpo`.
- `GET /admin/plantillas` devuelve `cuerpo` y `cuerpo_html` (null para plantillas heredadas y predeterminadas), además de los campos actuales.
- `PUT /admin/plantillas/{evento}` mantiene `{asunto, cuerpo}` para clientes existentes y acepta `cuerpo_html` opcional. Si llega HTML, el backend lo sanea, comprueba que tenga texto no vacío, deriva `cuerpo` del HTML normalizado y valida límites de 5000 caracteres en el texto y en el HTML almacenado. No confía en un `cuerpo` enviado simultáneamente: el servidor deriva y persiste el texto plano. Si no llega HTML, se comporta como hoy y guarda `cuerpo_html=NULL`.
- El backend valida las variables conocidas en asunto, HTML y texto derivado; las variantes de texto y HTML se guardan juntas en cada `Notificacion` al publicar el evento (snapshot). La clave de idempotencia contempla ambas variantes. Los envíos y reintentos pendientes conservan su snapshot, aunque se edite luego la plantilla.

## Seguridad y renderizado

- Permitir solo `p`, `br`, `strong`, `em`, `ul`, `ol`, `li` y `a`; en enlaces solo `href` HTTP(S) y atributos seguros controlados por servidor. Descartar etiquetas, atributos e imágenes no admitidos y el contenido activo (`script`/`style`); rechazar con 422 los enlaces con esquemas inseguros, incluso si llegan por API sin pasar por Angular. No permitir variables dentro de `href`: las variables van en el contenido de texto.
- Sustituir variables del HTML solo en nodos de texto, escapando los valores dinámicos; conservar saltos de línea en listas de observaciones/rechazos sin interpretar el contenido como HTML. El asunto sigue siendo texto plano. Derivar de la misma plantilla un texto legible (párrafos, listas, enlaces) para la alternativa MIME `text/plain` y WhatsApp, preservando los saltos de línea.
- `EmailSender.send` admite HTML opcional. Para el canal email, adjunta `text/plain` y el cuerpo HTML *dentro del diseño institucional existente*; para notificaciones sin HTML conserva la conversión actual de texto a párrafos escapados. Para WhatsApp siempre envía `cuerpo` (sin etiquetas). El backend es autoridad de saneamiento: la vista previa del navegador no es una barrera de seguridad.

## Interfaz y vista previa

- En `frontend/src/app/admin/plantillas/`, sustituir solo el textarea del cuerpo por un componente de editor visual accesible con barra (negrita, cursiva, listas y enlace; acciones de crear, editar y quitar enlace). Mantener el asunto como input, el máximo de caracteres, la acción de guardar por evento, estados de error/éxito y los chips de variables; insertar la variable en el cursor del editor, o en el asunto si ese campo estaba activo.
- Cargar plantillas `cuerpo_html` en el editor; las plantillas antiguas y predeterminadas (`cuerpo_html=null`) se inicializan a partir de `cuerpo` como texto escapado y párrafos. Los controles indican el estado de formato, admiten teclado y no requieren pegar HTML sin control.
- Agregar `POST /admin/plantillas/{evento}/preview`, protegido para admin: recibe el mismo contenido que `PUT`, no escribe en base de datos y devuelve `{asunto, cuerpo, cuerpo_html}` con variables reemplazadas por datos de ejemplo, usando el mismo saneamiento/renderizado que el envío. Angular lo presenta en un contenedor HTML seguro y muestra errores de validación sin guardar cambios. La pantalla no ejecuta scripts ni confía en HTML sin sanear.

## Archivos y pruebas

- Backend: `app/notificaciones/models.py`, migración `0007`, `admin_router.py`, `plantillas.py`, `events.py`, `service.py`, `infra/email.py`; tests de migración, API de plantillas, sustitución/escape de variables, enlaces peligrosos, texto plano y HTML multipart, WhatsApp, snapshots y compatibilidad histórica.
- Frontend: `admin/plantillas/plantillas.component.ts`, `admin-plantillas.service.ts`, componente editor y sus specs; dependencias TipTap. Probar accesibilidad básica de la barra, formato e inserción de variables en el cursor, edición/carga de plantilla anterior, guardado y vista previa.
- Verificar `pytest` desde `backend/`, Karma y `npm run build` desde `frontend/`. No publicar cambios ni desplegar sin acordar la rama del próximo push con el usuario.

## Errores y compatibilidad

Responder 422 ante contenido vacío, longitud excesiva, variables desconocidas o enlace inseguro; mostrar el error en el formulario sin perder la edición. Los clientes que sigan enviando solo texto conservan el comportamiento y formato anteriores. Correos enviados o pendientes sin `cuerpo_html` siguen generando su HTML escapado con el diseño institucional existente.

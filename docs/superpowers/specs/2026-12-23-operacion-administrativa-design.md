# Operación administrativa, cupos, auditoría y comunicación

## Intención

Ampliar FACE-UNT con herramientas operativas para gestionar alumnos,
bloques, cupos, cambios administrativos, reportes, auditoría, notificaciones
e historial visible para el alumno, sin alterar las reglas existentes de
permisos, inscripción, auditoría documental ni selección de convocatoria.

## Objetivos

- Mejorar la gestión y búsqueda del padrón de alumnos.
- Permitir cambiar administrativamente el bloque de una solicitud con control
  atómico de cupos.
- Centralizar métricas operativas en un dashboard filtrable.
- Extender exportaciones con materias, horarios y cupos.
- Registrar acciones administrativas con actor, fecha, motivo y cambios.
- Notificar por correo los eventos operativos relevantes.
- Mostrar al alumno una línea de tiempo completa de su solicitud.

## Fases aprobadas

### Fase 1 — Operación administrativa

- Gestión completa de alumnos.
- Panel de cupos.
- Cambio administrativo de bloque.
- Filtros y exportaciones avanzadas.

### Fase 2 — Control y métricas

- Auditoría de acciones.
- Dashboard operativo.

### Fase 3 — Comunicación y transparencia

- Notificaciones automáticas.
- Historial visible para el alumno.

La Fase 1 es la base de las fases siguientes.

## Fuera de alcance

- Cambiar la convocatoria elegida automáticamente por el backend.
- Permitir al alumno seleccionar bloques distintos por materia.
- Reducir cupos por debajo de asignaciones confirmadas.
- WhatsApp Business real; se conserva la simulación existente.
- Integración SIU Guaraní, OCR o IA.
- Cambiar permisos, roles o reglas documentales vigentes.

## Gestión de alumnos

Administración tendrá una vista de padrón con:

- búsqueda por DNI, nombre, correo y número de solicitud;
- filtros por convocatoria, carrera, bloque, estado y rango de fechas;
- ficha completa del alumno;
- solicitudes relacionadas;
- bloque actual;
- documentos y estados documentales;
- historial de eventos;
- notificaciones enviadas.

Se conservarán las operaciones actuales de edición, activación y
desactivación. Todas las consultas respetarán el rol: admin podrá operar y
auditor podrá consultar según las restricciones actuales.

## Cambio administrativo de bloque

Se agregará una operación protegida para admin:

```text
Solicitud + bloque nuevo + motivo obligatorio
```

Permitirá cambiar el bloque de solicitudes `BORRADOR` y solicitudes
confirmadas (`RECIBIDA` o estados posteriores), excepto solicitudes
rechazadas/eliminadas.

Validaciones:

- la solicitud existe y es accesible;
- el bloque nuevo pertenece a la misma convocatoria;
- el bloque nuevo pertenece a la misma carrera;
- el bloque nuevo está activo;
- existe cupo disponible;
- el bloque nuevo es diferente al actual.

La operación será atómica:

1. Bloquear solicitud y bloque nuevo.
2. Validar nuevamente todos los datos y el cupo.
3. Cambiar `Solicitud.bloque_id`.
4. Liberar implícitamente la ocupación del bloque anterior.
5. Registrar el cambio.
6. Crear el evento de notificación.
7. Confirmar la transacción.

El registro conservará bloque anterior, bloque nuevo, motivo, actor y fecha.
El cambio se visualizará en auditoría y en el historial del alumno.

## Cupos y panel operativo

Cada bloque mostrará:

- cupo inicial;
- incrementos acumulados;
- capacidad efectiva;
- solicitudes ocupadas;
- cupos disponibles;
- historial de incrementos;
- alumnos asignados.

La fórmula se mantiene:

```text
capacidad efectiva = cupo inicial + incrementos acumulados
cupo disponible = capacidad efectiva - solicitudes ocupadas
```

El panel permitirá consultar por convocatoria, carrera, bloque y estado.
Ninguna pantalla duplicará una fórmula diferente.

## Filtros y exportaciones

Los filtros del padrón, bloques y solicitudes incluirán:

- convocatoria;
- carrera;
- bloque;
- estado;
- rango de fechas.

Las exportaciones respetarán exactamente los filtros activos y ofrecerán:

- CSV;
- Excel (`.xlsx`);
- PDF/ZIP para legajos y documentación, conservando la función existente.

Los registros exportados incluirán alumno, solicitud, convocatoria, carrera,
bloque, materias, horarios, estado documental, cupos y fechas relevantes.

## Dashboard operativo

El dashboard mostrará:

- total de solicitudes;
- solicitudes por estado;
- alumnos por carrera;
- ocupación por bloque;
- documentos pendientes de auditoría;
- documentos observados;
- confirmaciones por día;
- últimos cambios administrativos.

Todos los indicadores se podrán filtrar por convocatoria, carrera, bloque y
rango de fechas. Las consultas usarán los mismos estados y fórmulas que el
resto de la aplicación.

## Auditoría de acciones

Se registrarán como mínimo:

- alta, edición, activación y cierre de convocatorias;
- creación y modificación de bloques;
- incrementos de cupo;
- cambios administrativos de bloque;
- edición, activación y desactivación de alumnos;
- cambios de requisitos;
- cambios de estados administrativos.

Cada evento registrará:

- actor;
- fecha y hora;
- entidad y clave;
- acción;
- motivo cuando corresponda;
- valores anteriores y nuevos cuando existan;
- IP si está disponible sin almacenar secretos.

Admin y auditor consultarán la auditoría según sus permisos. Los alumnos solo
verán los eventos propios que correspondan a su historial público.

## Notificaciones

La primera versión usará correo electrónico, con la idempotencia existente.
Se emitirán eventos para:

- solicitud creada;
- documentación recibida;
- documento observado;
- solicitud lista para corrección;
- documentación aprobada;
- cambio administrativo de bloque;
- solicitud rechazada;
- bloque sin cupo.

El correo de cambio de bloque incluirá bloque anterior, bloque nuevo, materias,
horarios, fecha y motivo. Los errores de envío no deben revertir la operación
principal; quedarán pendientes para reintento según el mecanismo existente.

WhatsApp real queda fuera de esta fase.

## Historial visible del alumno

El portal mostrará una línea de tiempo con:

- solicitud creada;
- datos actualizados;
- bloque seleccionado o modificado;
- documentos cargados;
- documentos observados;
- correcciones enviadas;
- auditorías relevantes;
- aprobación o rechazo;
- notificaciones emitidas.

La vista respetará ownership y ocultará notas internas, tokens, IP y datos de
otros alumnos.

## API y datos

Se agregarán endpoints protegidos para:

- búsqueda y filtros avanzados de alumnos/solicitudes;
- consulta de alumnos asignados a un bloque;
- cambio administrativo de bloque;
- dashboard con filtros;
- auditoría de acciones;
- exportaciones filtradas;
- historial público del alumno.

La operación de cambio de bloque podrá requerir una tabla de historial
específica o reutilizar el sistema de eventos existente, siempre que conserve
bloque anterior, nuevo, motivo, actor y fecha. Las migraciones deberán
preservar solicitudes y documentos existentes.

## Verificación

- Pruebas de búsqueda, filtros, permisos y paginación.
- Pruebas de cambio de bloque en borrador y confirmado.
- Pruebas de carrera/convocatoria, cupo lleno y concurrencia.
- Pruebas de liberación y ocupación de cupos.
- Pruebas de exportaciones con materias, horarios y cupos.
- Pruebas de dashboard por cada filtro.
- Pruebas de auditoría y ownership.
- Pruebas de idempotencia y reintento de notificaciones.
- Pruebas del historial visible sin datos internos.
- Suite backend, suite frontend, build y revisión manual responsive.

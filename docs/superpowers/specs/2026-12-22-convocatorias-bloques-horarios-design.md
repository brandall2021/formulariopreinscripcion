# Convocatorias, bloques horarios y cupos

## Intención

Permitir que FACE configure convocatorias académicas y que cada convocatoria
ofrezca, por carrera, bloques con varias materias, horarios y un cupo inicial
ampliable.
El alumno no elegirá la convocatoria: el sistema utilizará automáticamente la
única convocatoria activa y el alumno seleccionará un bloque de su carrera.

## Objetivos

- Administrar convocatorias desde el panel administrativo.
- Garantizar que exista como máximo una convocatoria activa.
- Administrar materias, bloques, horarios y cupos por convocatoria y carrera.
- Mostrar al alumno la convocatoria activa sin pedirle que la seleccione.
- Permitir elegir un bloque que contenga varias materias y sus horarios.
- Reservar el cupo únicamente al confirmar la solicitud.
- Evitar sobreasignar cupos ante confirmaciones concurrentes.
- Mostrar el bloque seleccionado en la solicitud, constancia, auditoría y
  reportes.
- Conservar el histórico de convocatorias y solicitudes existentes.

## Fuera de alcance

- Inscripción administrativa definitiva.
- Elección de un bloque diferente por materia.
- Cambio de bloque después de confirmar la solicitud.
- Lista de espera automática.
- Asignación automática de alumnos a bloques.
- Códigos de materia, aulas o docentes.
- Más de una convocatoria activa simultáneamente.

## Enfoques considerados

1. **Convocatoria única activa y bloque por solicitud — elegido.** El backend
   resuelve la convocatoria activa y el alumno selecciona un único bloque
   dentro de su carrera. Es coherente con el flujo actual y evita que el
   frontend pueda asociar una solicitud con un período incorrecto.
2. **Permitir que el alumno seleccione la convocatoria.** Es más flexible, pero
   duplica reglas de validación, permite elegir períodos cerrados y contradice
   la regla de negocio definida.
3. **Reservar cupo al crear el borrador.** Da una sensación inmediata de
   reserva, pero bloquea cupos abandonados y exige expiración/reconciliación.
   Se descarta para la primera versión.

## Convocatorias

La entidad existente `Convocatoria` continuará siendo el período académico y
mantendrá nombre, año, fechas de apertura/cierre y estado.

Administración podrá:

- listar convocatorias activas e históricas;
- crear convocatorias;
- editar sus datos;
- activar una convocatoria;
- desactivar o cerrar la convocatoria activa;
- consultar carreras, bloques y ocupación asociada.

La activación será una operación transaccional: desactivará la convocatoria
activa anterior y activará la nueva. La base de datos y el servicio deberán
evitar dos convocatorias activas en condiciones concurrentes. No se permitirá
el borrado físico de una convocatoria que tenga solicitudes asociadas; deberá
desactivarse.

Una convocatoria se considerará seleccionable para el portal solo cuando esté
activa y dentro de sus fechas de apertura/cierre, si estas fueron configuradas.
La API no aceptará `convocatoria_id` enviado por el alumno para crear o
confirmar una solicitud.

## Materias, bloques y horarios

Se incorporarán estas entidades:

- `Materia`: nombre y estado activo.
- `Bloque`: convocatoria, carrera, nombre, cupo inicial y estado.
- `BloqueMateriaHorario`: bloque, materia, día de semana, hora de inicio y hora
  de fin.

Un bloque pertenecerá a una única convocatoria y carrera, podrá contener varias
materias y cada materia del bloque tendrá un horario. No se permitirá repetir
la misma materia dentro de un bloque. Podrán existir varios bloques para la
misma carrera dentro de una convocatoria.

Administración podrá crear, modificar, activar, cerrar y consultar bloques.
No se eliminarán físicamente bloques ni materias que tengan solicitudes o
historial asociado. No se permitirá reducir el cupo inicial o la capacidad
efectiva por debajo de la cantidad de solicitudes confirmadas.

### Incrementos diarios de cupo

El cupo se administrará como una capacidad acumulativa:

```text
capacidad efectiva =
  cupo inicial + suma de incrementos diarios

cupo disponible =
  capacidad efectiva - solicitudes confirmadas
```

Administración podrá agregar cupos diariamente a un bloque. Cada incremento
registrará bloque, fecha, cantidad agregada, usuario administrador y fecha de
registro. Los incrementos no reemplazan el cupo anterior: se acumulan.

La operación no permitirá cantidades cero o negativas y deberá ser idempotente
si se reintenta con el mismo identificador de operación. No se permitirá
reducir cupos mediante esta operación. Si en el futuro se necesita reducir
capacidad, deberá ser una operación administrativa distinta que nunca deje la
capacidad efectiva por debajo de las asignaciones confirmadas.

La interfaz administrativa mostrará por bloque:

- cupo inicial;
- incrementos acumulados;
- historial de incrementos por día;
- capacidad efectiva;
- cupos ocupados;
- cupos disponibles;
- estado;
- materias y horarios;
- convocatoria y carrera asociadas.

## Flujo del alumno

1. El portal consulta la convocatoria activa disponible.
2. El alumno completa o selecciona su carrera.
3. El sistema consulta los bloques activos de esa carrera en la convocatoria.
4. El alumno ve cada bloque, sus materias, días y horarios, y selecciona uno.
5. La selección se guarda en el borrador.
6. El alumno puede cambiar de bloque mientras la solicitud siga en borrador.
7. Al confirmar, el backend vuelve a validar convocatoria, carrera, estado del
   bloque y cupo disponible.
8. La confirmación asigna el bloque y consume un cupo dentro de una transacción.

Si no existe convocatoria activa disponible, el portal informará que el período
de preinscripción está cerrado. Si un bloque se llena antes de confirmar, la
API rechazará la operación y el alumno deberá elegir otro bloque.

Una solicitud confirmada no podrá cambiar de bloque en esta primera versión.
La ocupación se calculará a partir de solicitudes confirmadas asociadas al
bloque; los borradores no consumirán cupo.

## Modelo de solicitudes

`Solicitud` incorporará una referencia obligatoria al bloque seleccionado para
las solicitudes confirmadas. Durante el borrador podrá estar vacía, pero no se
permitirá confirmar sin bloque.

La convocatoria seguirá asociada directamente a la solicitud y será asignada
por el backend. La carrera seleccionada deberá coincidir con la carrera del
bloque. Las solicitudes históricas conservarán sus relaciones aunque la
convocatoria o el bloque sean desactivados posteriormente.

## API

Se agregarán endpoints administrativos protegidos por rol `admin` para:

- ABM de convocatorias y activación exclusiva.
- ABM de materias.
- ABM de bloques.
- ABM de materias y horarios de un bloque.
- Agregar cupos a un bloque y consultar el historial de incrementos.
- Consulta de ocupación y alumnos asignados a un bloque.

Se agregarán endpoints de consulta para el portal:

- obtener la convocatoria activa;
- listar carreras y bloques disponibles de la convocatoria activa;
- consultar el detalle de materias y horarios de un bloque;
- seleccionar o modificar el bloque del borrador.

Los endpoints de confirmación resolverán la convocatoria activa en el servidor y
realizarán la validación final de cupos. Ningún identificador recibido del
cliente sustituirá esa comprobación.

## Seguridad y consistencia

- Solo `admin` podrá modificar convocatorias, materias, bloques, horarios y
  cupos.
- Auditores podrán consultar la información necesaria para revisar solicitudes.
- El alumno solo podrá consultar y seleccionar bloques de su propia solicitud.
- La activación exclusiva de convocatoria usará una restricción o estrategia
  transaccional equivalente.
- La reserva de cupo usará bloqueo/actualización atómica para impedir
  sobreasignación concurrente.
- Se validarán horarios con hora de inicio anterior a hora de fin.
- No se permitirá repetir una materia por su identidad dentro del mismo bloque.
- Los incrementos de cupo registrarán actor, fecha, cantidad y bloque.

## Migración y compatibilidad

- Crear tablas para materias, bloques y horarios.
- Crear el historial de incrementos de cupo.
- Agregar la referencia de bloque a solicitudes de forma compatible con datos
  existentes.
- Mantener intactas las solicitudes históricas y sus convocatorias.
- Adaptar los seeds demo para incluir una convocatoria, materias y bloques de
  ejemplo.
- No cambiar el significado de la convocatoria ya guardada en solicitudes
  existentes.

## Verificación

- Pruebas de ABM y autorización de convocatorias, materias, bloques y horarios.
- Pruebas de que nunca haya dos convocatorias activas.
- Pruebas de selección de bloque por carrera y convocatoria.
- Pruebas de que los borradores no consuman cupo.
- Pruebas de confirmación sin cupo y de confirmaciones concurrentes.
- Pruebas de cambio de bloque únicamente en borrador.
- Pruebas de constancia, auditoría, reportes y exportaciones con bloque y
  horarios.
- Pruebas frontend del flujo de consulta, selección y visualización del bloque.
- Migraciones Alembic, suite completa backend, suite frontend y build.

## Decisiones pendientes

- Definir si los días se almacenarán como valores normalizados (`LUNES`,
  `MARTES`, etc.) o como números ISO.
- Confirmar si las fechas de convocatoria serán obligatorias para poder
  activarla.

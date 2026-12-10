# Acceso exclusivo con Google y padrón general de alumnos

## Intención

Simplificar y asegurar el acceso administrativo para que se realice únicamente
con Google, y convertir la sección Alumnos en un padrón general desde el cual
se puedan crear, consultar, modificar, desactivar y reactivar personas sin
perder su historial académico o documental.

## Objetivos

- Eliminar de la interfaz y de la API el ingreso administrativo por contraseña.
- Autorizar únicamente cuentas Google previamente habilitadas como
  `admin` o `auditor`.
- Mostrar un listado general paginado de alumnos al abrir la sección.
- Permitir buscar y filtrar por estado activo/inactivo.
- Permitir a administradores dar de alta y modificar todos los datos del alumno.
- Implementar bajas lógicas mediante desactivación y permitir reactivación.
- Conservar solicitudes, documentos, auditorías, notificaciones e historial.
- Bloquear el portal a un alumno desactivado.

## Fuera de alcance

- Eliminar físicamente alumnos o información vinculada.
- Crear cuentas Google.
- Acceder a Gmail, Drive u otras APIs de Google.
- Modificar solicitudes desde el formulario maestro del alumno.
- Permitir que auditores creen, modifiquen o cambien el estado de alumnos.

## Enfoques considerados

1. **Eliminación real del login local y padrón paginado — elegido.** Se quitan
   formulario, endpoint, servicio y comandos de contraseña. El padrón usa
   paginación del servidor y bajas lógicas. Es el único enfoque que garantiza
   “solo Google” y mantiene buen rendimiento al crecer la cantidad de alumnos.
2. **Ocultar contraseña solo en frontend.** Es más corto, pero el endpoint
   seguiría permitiendo autenticación local y no cumple el requisito de
   seguridad.
3. **Mantener ambos accesos mediante una variable.** Facilita una transición,
   pero conserva complejidad y una vía de acceso que se pidió eliminar.

## Acceso administrativo

La pantalla `/login/admin` mostrará únicamente **Continuar con Google**. El
backend eliminará `POST /auth/admin/login`; cualquier intento recibirá `404`.

También se retirarán:

- autenticación local por contraseña;
- comandos CLI para crear o cambiar contraseñas;
- generación de hashes en datos demo;
- dependencia de Passlib/Bcrypt si ya no tiene otros usos;
- indicaciones de contraseñas administrativas en README y operación.

La CLI seguirá permitiendo listar, crear, activar y desactivar usuarios
administrativos por correo y rol, sin contraseña. La sección Usuarios seguirá
siendo el mecanismo normal de gestión.

La columna histórica `usuarios.password_hash` se conservará nullable e inerte
para evitar una migración destructiva innecesaria. Ninguna ruta o interfaz la
leerá ni expondrá. Las cuentas pueden ser Gmail o Google Workspace, pero siempre
deben estar previamente autorizadas en FACE.

## Padrón general de alumnos

### Vista principal

Al entrar a **Administración → Alumnos** se cargará la primera página sin exigir
una búsqueda previa.

```text
Alumnos                                  [Nuevo alumno]
[Buscar por DNI, nombre o correo] [Estado: Todos ▼]

Apellido y nombres | DNI | Correo | Estado | Acciones
Pérez, Ana         | ... | ...    | Activo | Ver / Editar / Desactivar

                    Anterior  Página 1 de N  Siguiente
```

- Tamaño de página: 25 registros.
- Orden predeterminado: apellido, nombres e ID.
- Búsqueda opcional por DNI, apellido, nombres o correo.
- Filtro: todos, activos o inactivos.
- La ficha expandida conserva solicitudes y últimas notificaciones actuales.

### Alta y modificación

Los administradores podrán editar:

- apellido;
- nombres;
- DNI;
- fecha de nacimiento;
- correo;
- celular;
- domicilio;
- discapacidad.

El alta no crea una solicitud. Correo y DNI se normalizan. El sistema rechazará
con `409` otro alumno con el mismo correo o DNI. Los campos obligatorios serán
apellido, nombres, DNI y correo.

Los auditores podrán consultar el listado y las fichas, pero no verán acciones
de alta, edición o cambio de estado.

### Baja lógica

`Alumno` incorporará `activo: bool`, con valor inicial `true` para registros
existentes y nuevos.

- **Desactivar** exige confirmación y conserva todos los datos relacionados.
- **Reactivar** vuelve a habilitar el acceso y futuras operaciones.
- Un alumno inactivo continúa visible al personal y en reportes históricos.
- Si intenta usar un JWT de alumno vigente, la API rechazará el acceso.
- Si solicita un nuevo OTP, la verificación no le permitirá iniciar sesión
  mientras exista un alumno inactivo con ese correo.

## API

- `GET /alumnos?q=&estado=&page=1&page_size=25`
  devuelve `{items, page, page_size, total, pages}`.
- `POST /alumnos` crea un alumno; solo `admin`.
- `PATCH /alumnos/{id}` modifica todos los campos permitidos; solo `admin`.
- `POST /alumnos/{id}/desactivar`; solo `admin`.
- `POST /alumnos/{id}/activar`; solo `admin`.

La búsqueda existente por `dni` se conservará como compatibilidad, pero usará
la misma respuesta paginada. Las operaciones devolverán una ficha completa.

## Datos y migración

- Añadir `alumnos.activo BOOLEAN NOT NULL DEFAULT TRUE`.
- Crear índice para consultas por estado.
- Mantener intactas claves foráneas y datos vinculados.
- No realizar borrados en cascada.

## Seguridad y auditoría operativa

- Todas las mutaciones de alumnos requieren rol `admin`.
- Los endpoints registran actor, acción y alumno objetivo sin guardar tokens.
- Un usuario administrativo desactivado sigue siendo rechazado por los guards
  existentes.
- Los errores de duplicado no exponen más datos del alumno existente.

## Verificación

- Pruebas backend de paginación, filtros, alta, edición, duplicados,
  desactivación/reactivación y bloqueo del portal.
- Prueba de que `/auth/admin/login` ya no existe.
- Pruebas frontend del login exclusivamente Google.
- Pruebas frontend del listado inicial, filtros, paginación y formularios.
- Migración Alembic, suite completa backend, suite completa frontend y build.
- Prueba manual final con una cuenta Google autorizada y un alumno desactivado.

## Decisiones del implementador

- Reutilizar la ficha, reenvío de notificaciones y descarga de constancia ya
  existentes.
- Usar modales o paneles accesibles dentro de la página para alta/edición, sin
  crear rutas adicionales.
- Conservar temporalmente la columna histórica de contraseña, pero sin ningún
  camino ejecutable que la utilice.

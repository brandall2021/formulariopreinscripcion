# Acceso administrativo con Google

## Intención

Permitir que un administrador habilite usuarios administrativos desde el panel
FACE y que esas personas ingresen con **Continuar con Google**, sin crear ni
compartir una contraseña nueva.

## Objetivos

- Agregar en Administración una sección para listar y crear usuarios.
- Registrar correo, rol (`admin` o `auditor`) y estado activo.
- Permitir el ingreso con Google únicamente a usuarios previamente habilitados.
- Conservar los roles, permisos y JWT internos existentes.
- Permitir activar o desactivar usuarios desde Administración.
- Mantener temporalmente el acceso actual por contraseña para no bloquear las
  cuentas existentes durante el despliegue.

## Fuera de alcance

- Acceder a Gmail, Drive u otras APIs de Google.
- Crear cuentas de Google.
- Autorizar automáticamente cualquier cuenta `@gmail.com`.
- Reemplazar el JWT interno por sesiones de Google.

## Enfoques considerados

1. **Google Identity Services más JWT interno — elegido.** El frontend obtiene
   una credencial de identidad de Google, el backend verifica su firma,
   audiencia, emisor y correo verificado, consulta el usuario local y emite el
   JWT FACE actual. Es el cambio más pequeño y conserva la autorización
   existente.
2. **OAuth Authorization Code con redirección backend.** Adecuado para solicitar
   acceso a APIs de Google o tokens de actualización, pero agrega callbacks,
   estado OAuth y más gestión de secretos sin aportar valor a este caso.
3. **Firebase Authentication.** Resuelve la autenticación, pero introduce otra
   plataforma y una migración mayor del flujo actual.

## Diseño funcional

### Administración de usuarios

El tablero administrativo tendrá una sección **Usuarios** con:

- listado de correo, rol, estado y método de acceso;
- formulario de alta con correo y rol;
- acciones para activar o desactivar;
- mensajes claros cuando el correo ya existe o la operación falla.

El alta no genera contraseña. El correo se normaliza a minúsculas. Se admite
cualquier cuenta Google verificada que haya sido habilitada previamente; no se
limita a `@gmail.com`, para permitir cuentas institucionales de Google
Workspace.

Un administrador no podrá desactivar su propia cuenta desde la interfaz, para
reducir el riesgo de bloqueo accidental. La CLI seguirá disponible para
recuperación operativa.

### Inicio de sesión

La pantalla de acceso administrativo mostrará **Continuar con Google** y
mantendrá, durante la transición, el formulario de email y contraseña como
acceso alternativo.

Flujo:

1. Google autentica a la persona y entrega un ID token al navegador.
2. El frontend envía el ID token al backend.
3. El backend valida criptográficamente el token y exige `email_verified=true`.
4. El backend busca el correo en `usuarios` y exige que esté activo.
5. El backend emite el JWT FACE actual con `sub` y `rol`.
6. El frontend navega a Auditoría o Administración según el rol.

Una cuenta Google válida pero no habilitada recibirá un mensaje genérico de
acceso no autorizado.

## Backend y datos

- Hacer opcional `usuarios.password_hash` para cuentas creadas desde el panel.
- Añadir una migración Alembic.
- Crear endpoints protegidos para listar, crear, activar y desactivar usuarios;
  solo el rol `admin` podrá utilizarlos.
- Crear `POST /auth/google` para verificar el ID token y emitir el JWT FACE.
- Validar el token con la biblioteca oficial de Google y el
  `GOOGLE_CLIENT_ID` configurado.
- No guardar tokens de Google.
- Registrar las operaciones administrativas relevantes en logs, sin secretos.

## Frontend y configuración

- Cargar Google Identity Services en el frontend.
- Configurar `GOOGLE_CLIENT_ID` en compilación/despliegue.
- Añadir el botón de Google y sus estados de carga/error.
- Añadir la gestión de usuarios al área `/admin`.
- Documentar en README y operación productiva la creación del OAuth Client ID,
  los orígenes autorizados y las variables requeridas.

## Seguridad y errores

- La autenticación de Google prueba identidad; la tabla local decide acceso y
  rol.
- No se confiará en correo o rol enviados directamente por el navegador.
- Se conservará el rate limit del acceso administrativo y se extenderá al
  endpoint de Google.
- Los errores externos no expondrán si un correo existe, está desactivado o
  tiene otro rol.
- Las credenciales y secretos no se incluirán en Git.

## Verificación

- Pruebas backend para token válido, audiencia incorrecta, correo no verificado,
  usuario inexistente, inactivo y roles permitidos.
- Pruebas de autorización y validación para los endpoints de usuarios.
- Pruebas frontend del botón de Google y del formulario administrativo.
- Build de frontend, suite backend y comprobación de migraciones.
- Prueba manual con un OAuth Client ID real en un origen autorizado.

## Decisiones del implementador

- Reutilizar los patrones visuales, guards, `ApiService` y `AuthService`
  existentes.
- Mantener compatibilidad temporal con usuarios de contraseña y dejar su
  retirada como una decisión posterior.

# Rediseño visual institucional FACE-UNT

## Intención

Unificar visualmente todo el sistema de preinscripción FACE-UNT —portal
público, flujo del alumno y administración— con una apariencia moderna,
clara, accesible y coherente, manteniendo la identidad institucional y sin
alterar reglas de negocio, permisos, datos ni funcionalidades existentes.

## Objetivos

- Consolidar colores, tipografía, espaciado, bordes, sombras y estados en un
  sistema visual compartido.
- Mantener el azul institucional como color principal, el rojo institucional
  como acento y alertas, fondos gris claro y superficies blancas.
- Mejorar la jerarquía visual de títulos, descripciones y acciones.
- Organizar la administración en secciones con navegación lateral, estado
  activo e iconografía consistente.
- Convertir la navegación administrativa en un menú desplegable en móviles.
- Unificar formularios, tablas, paneles, etiquetas de estado y estados de carga,
  vacío y error.
- Mantener navegación accesible con teclado, foco visible, etiquetas y
  mensajes anunciados correctamente.
- Adaptar todas las pantallas a escritorio, tableta y celular.

## Decisiones aprobadas

- Se adopta un enfoque conservador institucional: se conserva el logo, el
  azul FACE y el rojo institucional, con mejoras de composición y
  consistencia.
- El menú administrativo se organiza en Inicio, Gestión académica, Auditoría
  documental y Configuración.
- El portal del alumno conserva tres pasos: Datos personales,
  Documentación y Confirmación/seguimiento.
- Se implementará un sistema visual compartido, no estilos aislados por
  pantalla ni una librería visual externa.

## Fuera de alcance

- Cambiar reglas de negocio, permisos, estados o contratos API.
- Cambiar modelos, migraciones o estructura de base de datos.
- Cambiar textos legales o requisitos documentales.
- Cambiar el flujo funcional de auditoría, cupos, convocatoria o confirmación.
- Incorporar una dependencia de componentes visuales externa.
- Reemplazar el logo o la identidad institucional.

## Sistema visual

### Tokens globales

`frontend/src/styles.scss` será la fuente de los tokens compartidos:

- familia tipográfica institucional;
- colores de marca, texto, texto secundario, fondo, superficie, borde, éxito,
  advertencia, peligro e información;
- escala de tamaños tipográficos;
- escala de espaciado;
- radios de controles, tarjetas y paneles;
- sombras;
- alturas mínimas de controles;
- breakpoints de escritorio, tableta y móvil;
- estilos globales de foco, enlaces, controles y estados deshabilitados.

El contraste deberá cumplir WCAG AA para texto normal y controles. Los estados
siempre combinarán color con texto, icono o etiqueta.

### Componentes compartidos

Se crearán componentes presentacionales en `frontend/src/app/shared/`:

- `PageHeader`: título, descripción y acciones de la pantalla;
- `StatusBadge`: estado con texto y variante semántica;
- `ActionButton`: acción primaria, secundaria o destructiva con icono y
  etiqueta accesible;
- `EmptyState`: ausencia de datos con explicación y acción opcional;
- `LoadingState`: carga con texto y anuncio de estado;
- `ErrorMessage`: error contextual o general;
- `ProgressStepper`: pasos, paso actual, completado y navegación permitida;
- `FormSection`: agrupación de campos relacionados;
- `ResponsiveTable`: tabla con scroll en móvil y alternativa legible;
- `ConfirmDialog` o patrón modal accesible para acciones sensibles.

Estos componentes no contendrán servicios, reglas de negocio ni llamadas HTTP.
Recibirán datos por inputs y comunicarán acciones por outputs.

## Navegación

### Administración

El `AdminLayoutComponent` organizará el menú con grupos visibles según rol:

```text
Inicio
└── Tablero

Gestión académica
├── Convocatorias y bloques
└── Alumnos

Auditoría documental
├── Pendientes
├── Historial
└── Exportaciones

Configuración
├── Plantillas
└── Usuarios
```

Cada grupo tendrá icono sencillo, etiqueta textual, estado activo mediante
`routerLinkActive` y foco visible. No se ocultará información únicamente con
color o iconos.

En anchos móviles el sidebar será un menú desplegable:

- botón con `aria-expanded` y `aria-controls`;
- navegación oculta hasta abrirse;
- cierre automático al seleccionar una ruta;
- foco conservado en el control de apertura;
- contenido a ancho completo.

### Portal público y alumno

Se conservará el encabezado institucional con logo FACE-UNT, acceso
administrativo y estado de sesión. El flujo del alumno usará el
`ProgressStepper` en Datos personales, Documentación y
Confirmación/seguimiento.

Mientras una solicitud esté en borrador, el alumno podrá volver desde
Documentación a Datos personales sin perder `solicitudId`, datos, bloque
seleccionado ni documentos cargados. Las solicitudes confirmadas conservarán
el bloqueo de edición actual.

## Formularios

- Agrupar campos relacionados mediante `FormSection`.
- Usar dos columnas en escritorio y una en móvil.
- Mantener orden lógico y lectura vertical en pantallas pequeñas.
- Indicar campos obligatorios con texto visible y no solo un asterisco.
- Asociar mensajes de error al campo correspondiente.
- Mantener los validadores y mensajes de negocio actuales.
- Destacar una única acción primaria por sección.
- Usar acciones secundarias con borde y acciones destructivas en rojo con
  confirmación.
- Mantener el indicador de pasos en formularios largos.
- Evitar cambios de tamaño inesperados cuando aparece un error.

## Tablas, paneles y estados

- Usar paneles blancos sobre fondo gris claro.
- Mejorar separación de filas, encabezados y controles de tabla.
- Mantener scroll horizontal controlado en móviles.
- Alinear números y métricas; no truncar información importante.
- Agrupar búsqueda y filtros en una barra responsiva.
- Mostrar etiquetas para Activa, Inactiva, Pendiente, Aprobada, Observada,
  Rechazada, Cerrada y estados equivalentes existentes.
- Crear estados reutilizables para carga, ausencia de resultados y error.
- En administración, destacar cupo inicial, incrementos, capacidad efectiva,
  ocupados y disponibles sin cambiar cálculos existentes.

## Pantallas incluidas

### Públicas

- Login de alumno.
- Login administrativo.
- Consulta pública.
- Encabezado, pie y shell general.

### Alumno

- Datos personales.
- Selección de carrera y bloque.
- Documentación.
- Seguimiento.
- Confirmación y descarga de constancias.

### Administración

- Layout y navegación.
- Tablero.
- Convocatorias y bloques.
- Gestión de materias, horarios y cupos.
- Padrón de alumnos.
- Pendientes de auditoría.
- Historial.
- Exportaciones.
- Detalle de solicitud.
- Plantillas de correo.
- Usuarios.

Cada pantalla conservará sus rutas, guards, servicios, permisos, mensajes de
negocio y acciones actuales.

## Responsive

- Escritorio: shell centrado, paneles y formularios de dos columnas cuando
  corresponda.
- Tableta: reducción progresiva de columnas y espacios, conservando acciones.
- Móvil: una columna, controles de ancho completo, menú desplegable, tablas
  desplazables y acciones apiladas.
- No se introducirán scrolls horizontales en el documento completo.
- Las áreas táctiles tendrán al menos 44 px de alto.

## Accesibilidad

- Contraste AA.
- `:focus-visible` claro y consistente.
- Navegación completa mediante teclado.
- Etiquetas `label` asociadas a controles.
- `aria-current` en rutas activas.
- `aria-expanded` y `aria-controls` en menú móvil.
- `role="status"` para carga y éxito.
- `role="alert"` para errores.
- Confirmaciones accesibles para desactivar, eliminar, cerrar o cambiar estados.
- Iconos decorativos ocultos para lectores; iconos de acción con nombre
  accesible.
- No comunicar estados únicamente mediante color.

## Organización de cambios

1. Tokens globales y componentes compartidos.
2. Shell público, encabezado, pie y autenticación.
3. Stepper y flujo del alumno.
4. Layout y navegación administrativa.
5. Formularios y tablas de administración.
6. Auditoría, reportes, consulta y estados compartidos.
7. Responsive, accesibilidad y regresión visual.

Cada etapa conservará el comportamiento funcional existente y tendrá pruebas
unitarias de componentes afectadas.

## Verificación

- Pruebas unitarias de componentes compartidos.
- Pruebas unitarias de navegación, menú móvil y stepper.
- Pruebas de formularios y mensajes de error.
- Pruebas de tablas, estados vacío/carga/error y etiquetas.
- Build Angular de producción.
- Suite completa de pruebas frontend.
- Suite completa backend para comprobar que el rediseño no afecta contratos.
- Revisión manual en escritorio, tableta y móvil.
- Revisión manual de foco, teclado, contraste y lectores de pantalla.
- Verificación de que no cambian requests HTTP, rutas, permisos ni datos.

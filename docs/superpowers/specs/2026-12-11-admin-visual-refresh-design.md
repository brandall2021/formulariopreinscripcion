# Administración visual refresh

## Intención

Mejorar la claridad y la coherencia visual de **Administración** para que el
personal pueda encontrar el trabajo prioritario y completar tareas con menos
fricción. El alcance incluye el marco administrativo, Tablero, Auditoría,
Alumnos, Usuarios y Plantillas; el portal público y el portal del alumno quedan
fuera.

## Estado actual

- El menú lateral azul marino ya es fijo en escritorio, tiene estado activo y se
  convierte en menú desplegable en pantallas angostas.
- Las páginas usan combinaciones diferentes de encabezados, tarjetas, tablas,
  formularios y márgenes. Parte del estilo vive en `styles.scss` y otra parte en
  los estilos internos de cada componente.
- Reglas globales para `section`, `form` y `article` aplican el mismo marco a
  elementos anidados, y `styles.scss` repite reglas del encabezado dentro de su
  bloque móvil.
- El Tablero presenta indicadores y gráficos, mientras Auditoría y Alumnos son
  principalmente tablas de trabajo; el diseño debería respetar esas distintas
  tareas.

## Enfoques considerados

1. **Sistema coherente para toda Administración.** Unificar jerarquía, espacio,
   tarjetas, tablas, formularios, estados y acciones. Tiene el mayor alcance,
   pero resuelve la inconsistencia entre todos los módulos.
2. **Flujo operativo primero.** Hacer más visibles las colas, búsquedas,
   filtros, estados y acciones frecuentes en Auditoría y Alumnos. Facilita el
   trabajo diario, aunque por sí solo deja Usuarios y Plantillas desparejos.
3. **Tablero primero.** Dar prioridad a indicadores y gráficos con rutas hacia
   tareas que requieren atención. Es una entrega más acotada, pero no mejora el
   resto de Administración.

## Dirección seleccionada

Combinar los tres enfoques: un sistema coherente en todas las pantallas,
jerarquía operativa en las páginas de trabajo y un Tablero con indicadores y
gráficos más claros. Así cada módulo sigue sirviendo su tarea sin perder una
identidad visual común ni rehacer la navegación.

## Diseño

- Mantener la identidad FACE existente: azul marino `#1f3763`, rojo `#e30613`,
  dorado `#d9a928`, tinta `#172033`, superficie `#ffffff`, fondo `#f8fafc`,
  separador `#e5e7eb` y tipografía Inter.
- Crear una jerarquía compartida para encabezados de página, títulos de sección,
  textos secundarios, barras de filtros, tarjetas, tablas, mensajes de estado y
  acciones primarias/secundarias.
- Aplicar las mejoras solo al espacio `/admin` mediante clases/admin tokens
  acotados; no cambiar los estilos del portal público ni los flujos de datos.
- Preservar el menú lateral y su modo móvil, refinando consistencia, foco,
  resaltado de la sección activa y espaciado.
- En el Tablero, agrupar los indicadores principales antes de los gráficos y
  facilitar el acceso a las colas relevantes.
- En Auditoría y Alumnos, priorizar búsqueda/filtros y lectura de filas; mantener
  las acciones contextuales junto a sus registros.
- En Usuarios y Plantillas, ordenar formularios, estados de guardado/errores y
  contenido para facilitar lectura y edición.
- En móvil, apilar tarjetas y filtros; permitir que las tablas extensas se
  adapten sin ocultar datos ni acciones.
- Mantener controles semánticos, etiquetas accesibles, foco visible y objetivos
  táctiles de al menos `44 × 44 px`. Conservar los nombres accesibles de los
  botones icon-only existentes en Alumnos.

```text
┌ Administración FACE ───────┬─────────────────────────────────────────┐
│ Navegación actual          │ Título y contexto de la página           │
│ • Auditoría                │ Indicadores / filtros según la tarea     │
│ • Alumnos                  │ Contenido en tarjetas y tablas legibles   │
│ • Tablero                  │ Estados y acciones claros                │
│ • Plantillas / Usuarios    │                                         │
└────────────────────────────┴─────────────────────────────────────────┘
```

## Restricciones y no objetivos

- No cambiar APIs, datos, permisos, validaciones, rutas ni comportamiento de las
  acciones.
- No añadir dependencias ni cambiar la identidad cromática de FACE.
- No aplicar el rediseño al portal público ni al portal del alumno.
- No reemplazar etiquetas accesibles por iconos mudos ni reducir los objetivos
  táctiles existentes.

## Verificación

- Revisar el marco y cada página administrativa en escritorio y móvil.
- Mantener la suite frontend y la compilación de producción verdes.
- Comprobar visualmente que contenido, estados, errores y acciones sigan siendo
  visibles y accesibles.

# Administración FACE — Pulido visual

## Intención

Refinar la experiencia visual del panel administrativo de preinscripción para
que el personal encuentre antes las tareas importantes, lea estados y datos con
menos esfuerzo y use los mismos patrones entre módulos, sin cambiar lo que el
sistema hace.

## Contexto actual

- El repositorio es `formulariopreinscripcion`, Angular 20 standalone con SCSS.
- El checkout de trabajo se actualizó desde GitHub a `origin/master`
  (`50a82dd`), que añade Operaciones, Convocatorias y Bloques al panel.
- Ya existen una identidad visual compartida y un rediseño FACE amplio:
  `docs/superpowers/specs/2026-12-22-redesign-visual-face-design.md`. Este trabajo
  es un pulido incremental del panel actual, no una repetición del rediseño.
- El Admin actual incluye Tablero, Alumnos, Auditoría documental, Usuarios,
  Plantillas, `/admin/operaciones/{dashboard,alumnos,auditoria,cambio-bloque/:id}`
  y `/admin/{convocatorias,bloques}`. La ruta pública inicial es `/login`.
- La rama de trabajo se basa en el `origin/master` actualizado; la antigua rama
  visual basada en `a72af2e` se conserva separada, no se mezcla a ciegas.

## Referencias visuales del usuario

Las capturas llegaron adjuntas a la conversación, pero no están guardadas en el
repositorio y el implementador no recibirá esos adjuntos. Las siguientes
descripciones sustituyen a las imágenes y son la referencia visual para planear
y verificar el resultado; no se requiere disponer de los archivos originales.
En el checkout actualizado, las tres pantallas representadas existen:

- **Marco administrativo:** encabezado azul institucional con logo y “Salir”;
  navegación izquierda blanca agrupada, selección activa claramente visible;
  contenido en una columna principal alineada a la izquierda.
- **Plantillas de correo:** título/contexto arriba; panel de edición amplio con
  asunto, barra de formato, cuerpo, variables insertables, “Guardar plantilla” y
  “Ver vista previa”.
- **Operaciones sobre alumnos** (`/admin/operaciones/alumnos`): navegación
  lateral; filtros en una franja horizontal sobre una tabla compacta; estado y
  acción “Cambiar bloque” alineada por fila; paginación debajo.
- **Convocatorias** (`/admin/convocatorias`): título/contexto; formulario
  vertical para crear; tabla de convocatorias con estado y acciones de
  activar/desactivar/editar. En la captura, el enlace “Administrar bloques y
  materias” sobre fondo claro tiene contraste insuficiente; debe corregirse.
- **Bloques** (`/admin/bloques`): es el destino del enlace de Convocatorias y
  debe conservar el mismo lenguaje visual, sin alterar reglas ni fórmulas de
  cupos.

Las imágenes originales son referencias de composición, no especificaciones de
datos o comportamiento; las descripciones de esta sección son las únicas
referencias portables. Las rutas y funcionalidades ya existen en `origin/master`.

## Enfoques considerados

1. **Pulir coherentemente todo el panel administrativo existente — elegido.**
   Aplicar jerarquía, espaciado, filtros, tablas, estados y acciones al Tablero,
   Alumnos, Auditoría, Operaciones, Convocatorias, Bloques, Plantillas y Usuarios.
   Los módulos ya existen en la base actual.
2. **Ajuste focalizado a las tres pantallas capturadas.** Menos alcance inicial,
   pero dejaría desparejos los demás módulos administrativos.
3. **Rediseñar también el portal público y del alumno.** Tendría otro público y
   otro flujo; no coincide con las capturas ni con el alcance elegido.

**Elección:** enfoque 1, solicitado por el usuario.

## Objetivos

- Unificar jerarquía, espaciado, densidad, paneles, filtros, tablas y estados
  entre los módulos administrativos existentes.
- Hacer más evidentes las acciones primarias y distinguirlas de acciones
  secundarias o destructivas.
- Mejorar la lectura de filas extensas, metadatos, resultados de auditoría y
  plantillas de correo en escritorio y móvil.
- Mantener los patrones operativos de las capturas como referencia: filtros
  cerca de resultados, estados legibles y acciones alineadas con su registro.

## No objetivos

- No rediseñar `/login`, `/consulta` ni el portal del alumno
  (`/portal/datos`, `/portal/documentos`, `/portal/seguimiento`).
- No agregar módulos, rutas o capacidades nuevas de administración; solo
  mejorar visualmente los existentes.
- No cambiar rutas, roles, permisos, APIs, textos de negocio, validaciones,
  estados ni decisiones de auditoría.
- No modificar backend ni añadir una biblioteca visual pesada.

## Anti-objetivos

- Sería un fallo cambiar reglas de negocio o hacer que una acción administrativa
  se comporte distinto por una modificación visual.
- Sería un fallo aplicar nuevos estilos globales a `form`, `section`, `article`
  u otros selectores compartidos que alteren el portal público.
- Sería un fallo ocultar datos o acciones de tablas en móvil, o usar solo color
  para comunicar estados.
- Sería un fallo rehacer la identidad institucional de FACE.

## Dirección visual

### Identidad y tokens

Se conserva la identidad ya definida por FACE:

- Azul marino `#1f3763`: navegación, títulos y acciones principales.
- Rojo `#e30613`: acento institucional y acciones destructivas/urgentes, no
  decoración repetida.
- Dorado `#d9a928`: foco/selección y señal de atención secundaria.
- Tinta `#172033`, fondo `#f8fafc`, superficies `#ffffff`, separador `#e5e7eb`.
- Tipografía Inter, ya cargada por el proyecto; no se añade otra familia.

El trabajo puede refinar los tokens y las relaciones de contraste bajo
`.admin-shell`/`.admin-content`, pero no cambiar los valores institucionales sin
una razón de accesibilidad comprobable.

### Tipografía y jerarquía

- Título de página: alineado a la izquierda, tamaño fluido aprox. 28–32 px.
- Títulos de sección: 18–20 px; subtítulos y ayuda: 14–16 px.
- Datos de tabla: 14–16 px con nombres/valores largos permitidos a envolver.
- Usar sentence case; evitar etiquetas ornamentales, rótulos en mayúsculas y
  acentos tipográficos arbitrarios.

### Layout

El marco lateral actual se conserva; el contenido se organiza según tarea, no
como una sucesión de tarjetas idénticas. El énfasis del rediseño será un único
patrón por pantalla: encabezado/contexto, controles de trabajo y resultados.

```text
┌────────────────── FACE / usuario ───────────────────────────┐
│ Navegación   │ Título + contexto              Acción primaria│
│              │ Filtros y controles agrupados                 │
│              │ Tabla/panel de trabajo con estado y acciones  │
│              │ Carga, vacío y error en el mismo contexto      │
└──────────────┴───────────────────────────────────────────────┘
```

- **Plantillas:** separar visualmente asunto, cuerpo/editor, inserción de
  variables, vista previa y guardado; hacer clara la relación entre la plantilla
  actual y su estado de guardado.
- **Alumnos:** preservar búsqueda/filtros próximos al padrón; ordenar acciones
  contextuales y la expansión de datos/solicitudes sin sobrecargar cada fila.
- **Tablero:** priorizar indicadores y alertas operativas antes de gráficos.
- **Auditoría:** mantener filtros y exportación junto al historial; distinguir
  estados y motivos sin depender solo del color.
- **Usuarios:** conservar formulario y tabla con estados de cuenta y rol
  claramente comparables.
- **Operaciones administrativas:** dar jerarquía al dashboard operativo,
  agrupar filtros, ordenar tabla/estado/paginación y alinear “Cambiar bloque” con
  cada solicitud, sin alterar controles ni permisos.
- **Convocatorias/Bloques:** dar jerarquía clara al formulario de altas/edición,
  estados y tabla; asegurar contraste del enlace a “Administrar bloques y
  materias” y mantener visibles sus acciones.

En acciones secundarias, el estilo debe depender del contexto: se conserva el
sidebar blanco existente sin recolorearlo; sobre superficies blancas, “ghost”
debe mostrar texto y borde azul con fondo claro para no desaparecer.

### Principios

- Un solo acento memorable: la navegación institucional azul y su señal roja de
  marca; el resto de la interfaz queda sobrio y orientado al trabajo.
- Menos contenedores anidados; los paneles agrupan una tarea completa.
- Acciones primarias, secundarias y destructivas tienen jerarquía consistente.
- Las tablas deben ser escaneables; los formularios, claros y sin controles
  apretados.
- Sin animación decorativa; el movimiento solo comunica una acción del usuario.

## Restricciones técnicas y de alcance

- Angular 20 standalone, SCSS, Jasmine/Karma existentes.
- Los estilos compartidos nuevos continúan acotados a
  `.admin-shell`/`.admin-content`; los estilos particulares pueden quedar en el
  componente cuando pertenezcan solo a esa pantalla.
- No alterar los patrones accesibles ya presentes: labels, `aria-*`, foco
  visible, teclado, targets táctiles de al menos `44 × 44 px` y controles
  icon-only con nombres accesibles.
- No modificar `ApiService`, interceptores, guards, contratos API o lógica de
  negocio.
- Las mejoras son para pantallas administrativas existentes, no para los
  módulos representados solo en las capturas.

## Criterios de aceptación

- Tablero, Alumnos, Auditoría, Operaciones, Convocatorias, Bloques, Usuarios y
  Plantillas comparten jerarquía visual coherente, conservando sus diferencias
  de tarea.
- Los filtros y las acciones frecuentes son fáciles de localizar; los estados
  loading, error, vacío y éxito siguen diferenciándose.
- A 320–390 px no se recortan acciones primarias ni filtros; las tablas siguen
  permitiendo acceder a sus datos y acciones.
- Se conserva la identidad FACE y no se afecta el portal público/alumno.
- Se ejecutan las pruebas frontend completas y se informa el resultado en
  comparación con la base `50a82dd` (32 fallos de 196 pruebas); se investigan
  fallos nuevos atribuibles a esta rama sin ampliar el alcance a deuda previa.
  `npm run build` pasa; las pantallas se inspeccionan visualmente en escritorio
  y viewport móvil.

## Lo que queda al implementador

- Determinar, revisando cada componente existente, cuáles reglas repetidas deben
  migrarse a los patrones compartidos y cuáles siguen siendo específicas.
- Resolver cualquier conflicto entre estilos locales y `.admin-content` sin
  aumentar especificidad global.
- Agregar pruebas visuales/de estructura y responsive solo donde validen
  comportamiento observable; no duplicar tests sin valor.
- Comparar el resultado con las descripciones de referencia de esta sección
  (no con archivos de imagen ausentes) y retirar adornos que no aporten claridad.

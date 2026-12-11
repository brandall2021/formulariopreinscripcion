# Iconos para las acciones del padrón de alumnos

## Intención

Reducir el desorden visual de **Administración → Alumnos** reemplazando todas
las etiquetas de botón por iconos en el padrón, sus detalles y el formulario.
El objetivo es liberar espacio para leer los datos sin quitar ninguna acción.

## Alternativas

1. **Iconos solos en toda la pantalla — elegida por la usuaria.** SVG integrados
   y sin dependencias nuevas para alta, búsqueda, paginación, detalle, edición,
   activar/desactivar, purga, reenvío, descarga, guardar, cancelar y reintentar.
   Reduce más el ruido; cada control necesita tooltip y nombre accesible para que
   el significado siga disponible.
2. **Enfoque híbrido.** Iconos para acciones repetidas por fila, con texto visible
   en alta, búsqueda y confirmación destructiva. Mejora el descubrimiento para
   usuarios nuevos, pero no cumple la preferencia de que todos sean iconos.

## Diseño elegido

- Solo se moderniza la pantalla Alumnos y los componentes que aparecen en ella;
  navegación lateral y otras áreas quedan fuera.
- Los controles conservan elementos HTML `<button>` para teclado y lectores de
  pantalla, pero visualmente son iconos sin botones rectangulares ni texto
  permanente.
- Usar SVG inline, `aria-label` y `title` en español, objetivo táctil de al menos
  44 × 44 px, foco visible y estado deshabilitado perceptible.
- Paleta existente de FACE: azul marino `#1f3763`, rojo `#e30613`, dorado de foco
  `#d9a928`, tinta `#172033`, superficie blanca `#ffffff` y separador `#e5e7eb`.
  Tipografía heredada Inter; no se cambian colores globales.
- Alinear iconos por fila en una hilera compacta que pueda envolver en móvil.
  Acciones normales usan tinta/azul; eliminar usa rojo. La advertencia en texto
  y el campo de confirmación por DNI permanecen dentro del diálogo de purga.
- No se cambian permisos, llamadas API, validación, handlers ni comportamiento
  de roles.

### Boceto

```text
PADRÓN
┌────────────────────────────────────────────────────────────┐
│ Alumno       DNI       Correo        Estado    Acciones      │
│ Ana Pérez    …         …             Activo    [◉][✎][↻][⌫] │
└────────────────────────────────────────────────────────────┘
```

Los símbolos son una guía de intención (ver, editar, estado, borrar); la
implementación usa SVG consistentes con trazo `currentColor`.

## Revisión de diseño

El riesgo de iconos desconocidos se compensa con nombres accesibles y tooltips,
sin volver a añadir etiquetas visibles. La paleta, tipografía y foco dorado
provienen del sistema FACE existente; se evita instalar una biblioteca de iconos
o introducir adornos ajenos al producto.

## Verificación

- Tests comprueban los nombres accesibles, acciones/roles y que no reaparezcan
  etiquetas visibles dentro de los botones de Alumnos.
- Ejecutar la suite completa del frontend y `npm run build`.

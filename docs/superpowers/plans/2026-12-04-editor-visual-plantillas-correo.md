# Editor visual de plantillas de correo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Editar visualmente el cuerpo de las tres plantillas de correo FACE y enviar formato seguro sin alterar el texto plano, WhatsApp ni mensajes históricos.

**Architecture:** `cuerpo` sigue siendo el contrato de texto plano; `cuerpo_html` es opcional y se sanea en el backend antes de persistir. El evento copia ambas variantes a la notificación, y el SMTP inserta HTML formateado en el marco institucional existente. TipTap solo edita contenido permitido; la vista previa usa el mismo renderizado seguro del backend.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy/Alembic, PostgreSQL, `nh3` (HTML sanitizer), Angular 20 standalone, TipTap (`@tiptap/core`, `@tiptap/starter-kit`, `@tiptap/extension-link`), pytest, Karma.

**Spec:** `docs/superpowers/specs/2026-12-04-editor-visual-plantillas-correo-design.md`

## Global Constraints

- Editar solo OBSERVADA, APROBADA y RECHAZADA; asunto sin formato, máximo 200 caracteres.
- `cuerpo` texto obligatorio hasta 5000 caracteres y `cuerpo_html` opcional hasta 5000 caracteres; permitir solo `p`, `br`, `strong`, `em`, `ul`, `ol`, `li`, `a` con enlaces HTTP(S), sin imágenes ni estilos.
- `cuerpo_html=NULL` conserva el correo anterior (texto escapado en plantilla HTML institucional); WhatsApp y parte MIME `text/plain` nunca reciben etiquetas.
- No interpolar variables en atributos ni HTML confiando en el cliente. Escapar valores dinámicos y validar todas las variables.
- No sobrescribir notificaciones emitidas ni encoladas. No hacer push sin preguntar al usuario la rama de destino inmediatamente antes de cada push; no desplegar sin autorización.
- Repo `/home/brandall/desarrollo/formulariopreinscripcion`, branch actual `feature/google-auth`; `backend/` es cwd obligatorio para pytest/migraciones. No hay AGENTS.md local. Antes de implementar, comprobar árbol Git y leer spec.
- Test DB: `DATABASE_URL=postgresql+psycopg://face:face@localhost:5433/face_test SECRET_KEY=x`, Python `/tmp/opencode/face-venv-g/bin/python`. Frontend: `CHROME_BIN=/tmp/opencode/chrome-nosandbox.sh npx ng test --watch=false --browsers=ChromeHeadless`; `npm run build`.

## Mapa de archivos e interfaces

- `backend/app/infra/migrations/versions/0007_html_plantillas_email.py`: columnas nullable; `backend/app/notificaciones/models.py`: campos ORM.
- `backend/app/notificaciones/html_seguro.py` (nuevo): `sanear_html(html: str) -> str`, `texto_de_html(html: str) -> str`, `renderizar_html(html: str, contexto: dict[str,str]) -> str`, `html_desde_texto(texto: str) -> str`. No necesita DB ni FastAPI.
- `backend/app/notificaciones/plantillas.py`: `preparar_plantilla(asunto, cuerpo, cuerpo_html) -> dict`, `renderizar_mensaje(plantilla, contexto) -> dict`, `construir_mensaje_completo(db, evento, nombre, numero, datos) -> dict`. Retener `construir_mensaje(...) -> tuple[str,str]` para consumidores existentes.
- `backend/app/notificaciones/admin_router.py`: PUT compatible, GET con `cuerpo_html`, POST `/{evento}/preview` (admin, sin commit).
- `backend/app/notificaciones/events.py`: snapshot por canal; `backend/app/notificaciones/service.py`: pasa HTML solo para email cuando existe; `backend/app/infra/email.py`: `send(to, subject, body, body_html=None)`, `render_email(..., body_html=None)`.
- `frontend/src/app/admin/plantillas/editor-correo.component.ts` (nuevo): editor TipTap con API Angular `@Input() html`, `@Output() htmlChange`, métodos `insertarVariable(token)`, `obtenerHtml()`; destruye instancia al salir.
- `frontend/src/app/admin/plantillas/admin-plantillas.service.ts`: DTO y preview; `plantillas.component.ts`: integra editor, asunto/chips/preview/guardado. Specs del editor y de la pantalla.

---

### Task 1: Persistencia opcional sin migrar mensajes históricos

**Files:**
- Create: `backend/app/infra/migrations/versions/0007_html_plantillas_email.py`
- Modify: `backend/app/notificaciones/models.py`
- Test: `backend/tests/test_migraciones.py`

**Interfaces:**
- Produces: `PlantillaEmail.cuerpo_html: str | None`, `Notificacion.cuerpo_html: str | None`; ambos `nullable=True`, default `None`.

- [ ] **Step 1: Escribir prueba de migración que falla**

Extender `test_migraciones.py` con una prueba aislada siguiendo el patrón `test_migracion_conserva_documentos_reenviados`: borrar schema test + `alembic_version`, ejecutar `alembic upgrade 0006` (la migración 0005 **ya siembra** la fila `plantillas_email` de `APROBADA`; no insertarla nuevamente), insertar las filas `alumnos`, `convocatorias`, `carreras` y `solicitudes` con los IDs 9001 y las columnas requeridas exactamente como en `test_migracion_conserva_documentos_reenviados`, y después la notificación antigua:

```python
with test_engine.begin() as conn:
    conn.execute(text("""
        INSERT INTO notificaciones (solicitud_id, evento, canal, destinatario,
                                    estado, asunto, cuerpo, intentos,
                                    idempotency_key, created_at)
        VALUES (9001, 'APROBADA', 'email', 'migracion@example.com',
                'PENDIENTE', 'Aprobada', 'Texto histórico', 0,
                'historica-html-0007', now())
    """))
# Tras migrar a head:
with test_engine.connect() as conn:
    asunto, cuerpo, html = conn.execute(text(
        "SELECT asunto, cuerpo, cuerpo_html FROM plantillas_email WHERE evento='APROBADA'"
    )).one()
    assert asunto and cuerpo and html is None
    cuerpo, html = conn.execute(text(
        "SELECT cuerpo, cuerpo_html FROM notificaciones WHERE idempotency_key='historica-html-0007'"
    )).one()
    assert (cuerpo, html) == ("Texto histórico", None)
```

- [ ] **Step 2: Ejecutar rojo** — `DATABASE_URL=postgresql+psycopg://face:face@localhost:5433/face_test SECRET_KEY=x /tmp/opencode/face-venv-g/bin/python -m pytest -q tests/test_migraciones.py::test_migracion_html_preserva_cuerpo_antiguo` desde `backend/`; esperar error por columnas inexistentes o falta de revisión 0007.
- [ ] **Step 3: Implementar columna y migración**

```python
# revision="0007", down_revision="0006"
def upgrade():
    op.add_column("plantillas_email", sa.Column("cuerpo_html", sa.Text(), nullable=True))
    op.add_column("notificaciones", sa.Column("cuerpo_html", sa.Text(), nullable=True))

def downgrade():
    op.drop_column("notificaciones", "cuerpo_html")
    op.drop_column("plantillas_email", "cuerpo_html")
```

En ambos modelos: `cuerpo_html: Mapped[str | None] = mapped_column(Text, nullable=True)`; mantener `cuerpo` sin cambios. La prueba `test_migracion_crea_todas_las_tablas` debe seguir pasando.

- [ ] **Step 4: Ejecutar verde** — prueba de migración y luego `pytest -q tests/test_migraciones.py`; comprobar 0 fallas.
- [ ] **Step 5: Commit** — `git add backend/app/infra/migrations/versions/0007_html_plantillas_email.py backend/app/notificaciones/models.py backend/tests/test_migraciones.py && git commit -m "feat(plantillas): persistir HTML opcional sin alterar mensajes previos"`.

### Task 2: Seguridad, texto plano y renderizado aislado del HTML

**Files:**
- Create: `backend/app/notificaciones/html_seguro.py`
- Modify: `backend/pyproject.toml`
- Test: `backend/tests/test_html_seguro.py` (nuevo)

**Interfaces:**
- Produces: `sanear_html(html: str) -> str` (lanza `ValueError` por esquema peligroso/placeholder en href), `texto_de_html(html: str) -> str`, `renderizar_html(html: str, contexto: dict[str,str]) -> str`, `html_desde_texto(texto: str) -> str`.
- Depends on: `nh3` (agregar a `dependencies`, instalar en venv de test con `pip install -e .` desde `backend/`). No marcar HTML del navegador como seguro.

- [ ] **Step 1: Pruebas de comportamiento que fallan**

```python
def test_html_saneado_no_admite_codigo_ni_enlaces_inseguros():
    assert "<script" not in sanear_html("<p>Hola<script>alert(1)</script></p>")
    assert "alert(1)" not in sanear_html("<p>Hola<script>alert(1)</script></p>")
    with pytest.raises(ValueError, match="enlace"):
        sanear_html('<p><a href="javascript:alert(1)">abrir</a></p>')
    with pytest.raises(ValueError, match="enlace"):
        sanear_html('<a href="{{url_portal}}">portal</a>')

def test_variables_escapeadas_solo_en_texto():
    assert "&lt;img" in renderizar_html(
        "<p>Hola {{alumno_nombre}}</p>", {"alumno_nombre": "<img src=x>"})
    assert "<img" not in renderizar_html(
        "<p>Hola {{alumno_nombre}}</p>", {"alumno_nombre": "<img src=x>"})

def test_lista_y_enlace_tienen_alternativa_legible():
    assert "1. DNI" in texto_de_html("<ol><li>DNI</li></ol>")
    assert "https://face.unt.edu.ar" in texto_de_html(
        '<p><a href="https://face.unt.edu.ar">Portal</a></p>')
```

También probar que `html_desde_texto("A\nB\n\nC")` escapa `<` y respeta párrafos/saltos; valores de observaciones con `\n` generan `<br>` al interpolarlos, nunca HTML interpretado.

- [ ] **Step 2: Ejecutar rojo** — `... python -m pytest -q tests/test_html_seguro.py`, esperar ImportError por módulo faltante.
- [ ] **Step 3: Implementar mínimo** — usar `nh3.clean(..., tags={"p","br","strong","em","ul","ol","li","a"}, attributes={"a":{"href"}}, url_schemes={"http","https"}, clean_content_tags={"script","style"})`. Antes de `clean`, inspeccionar con `HTMLParser` los `href` originales de `<a>` y rechazar `{{`/`}}` o URLs cuyo `urlsplit(href).scheme` no sea http(s) o sin `netloc`; al final forzar en links saneados `rel="noopener noreferrer"` y no permitir atributos originales adicionales. `renderizar_html` debe sustituir placeholders solo en nodos de texto (parser/serializador HTML) con `html.escape(valor).replace("\n", "<br>")`; preservar etiquetas y sus atributos ya validados. Implementar `texto_de_html` con `HTMLParser` que maneje `p`/`br`/`li`, contadores `ol`, viñetas `ul`, cierre de bloques y texto de enlace `Etiqueta (URL)`; usar `html.unescape` provisto por el parser. `html_desde_texto` convierte párrafos escapados a `p` y líneas simples a `br`. Evitar sustituciones regex sobre HTML completo (abriría HTML injection en atributos).
- [ ] **Step 4: Ejecutar verde** — `... python -m pytest -q tests/test_html_seguro.py`; revisar que fallos de seguridad sean 422 en Task 3, no 500.
- [ ] **Step 5: Commit** — `git add backend/pyproject.toml backend/app/notificaciones/html_seguro.py backend/tests/test_html_seguro.py && git commit -m "feat(plantillas): sanear HTML y derivar texto legible"`.

### Task 3: API admin compatible y preview idéntico al envío

**Files:**
- Modify: `backend/app/notificaciones/plantillas.py`, `backend/app/notificaciones/admin_router.py`
- Test: `backend/tests/test_plantillas.py`

**Interfaces:**
- Consumes: `sanear_html`, `texto_de_html`, `renderizar_html`, `html_desde_texto` (Task 2).
- Produces: `preparar_plantilla(asunto: str, cuerpo: str, cuerpo_html: str | None) -> dict[str,str | None]` con claves `asunto,cuerpo,cuerpo_html`; `renderizar_mensaje(base: dict, contexto: dict[str,str]) -> dict` con mismas claves; `construir_mensaje_completo(db, evento, nombre, numero, datos) -> dict`; `construir_mensaje` existente sigue retornando `(asunto,cuerpo)`.

- [ ] **Step 1: Añadir tests HTTP rojos con fixture `client`/`_headers` existentes**

```python
res = await client.put("/admin/plantillas/APROBADA", headers=_headers(), json={
    "asunto": "Hola {{alumno_nombre}}",
    "cuerpo": "ignorar este texto",
    "cuerpo_html": "<p>Hola <strong>{{alumno_nombre}}</strong></p>",
})
assert res.status_code == 200
assert res.json()["cuerpo"] == "Hola {{alumno_nombre}}"
assert "<strong>" in res.json()["cuerpo_html"]
previa = await client.post("/admin/plantillas/APROBADA/preview",
    headers=_headers(), json=res.json())
assert previa.status_code == 200
assert "<strong>Ana Pérez</strong>" in previa.json()["cuerpo_html"]
assert previa.json()["cuerpo"] == "Hola Ana Pérez"
```

Probar preview 401/403, que no modifica `PlantillaEmail`, 422 por `javascript:`/variable desconocida/cuerpo vacío/HTML mayor de 5000, PUT solo texto deja `cuerpo_html is None` y los tests previos siguen verdes.

- [ ] **Step 2: Ejecutar rojo** — `... python -m pytest -q tests/test_plantillas.py`, esperar ausencia de `cuerpo_html` y 404 preview.
- [ ] **Step 3: Implementar** — en `PlantillaIn` dejar `cuerpo: str` y sumar `cuerpo_html: str | None = None`; `preparar_plantilla` recorta asunto, valida 1..200, si hay HTML sanea → deriva texto con `texto_de_html` y comprueba 1..5000 para cada representación; si no lo hay usa cuerpo existente con validación 1..5000; comprueba variables desconocidas en asunto, texto y HTML. Traducir `ValueError` a `HTTPException(422, str(exc))` tanto en PUT como preview. `plantilla_vigente` y `_salida` siempre devuelven `cuerpo_html` nullable, defaults `None`. `renderizar_mensaje` usa `renderizar` actual para asunto/texto y `renderizar_html` para HTML; evitar regenerar el texto a partir de HTML ya interpolado (podría tratar valores del alumno como marcado). `construir_mensaje_completo` obtiene contexto actual y usa esta función; `construir_mensaje` delega y devuelve solo asunto/texto. Preview compone `construir_contexto("Ana Pérez", "FACE-2026-00001", {"observaciones": [...], "rechazados": [...]})`, sin consultar ni escribir plantilla DB, y renderiza la entrada saneada. Si llegan `cuerpo_html=""`, rechazar como vacío, no tratar como legacy.
- [ ] **Step 4: Ejecutar verde** — suite `test_plantillas.py` completa; comparar respuesta preview con el mismo `renderizar_mensaje` invocado para evento real.
- [ ] **Step 5: Commit** — `git add backend/app/notificaciones/plantillas.py backend/app/notificaciones/admin_router.py backend/tests/test_plantillas.py && git commit -m "feat(plantillas): validar HTML y ofrecer vista previa segura"`.

### Task 4: Snapshots por canal y multipart institucional

**Files:**
- Modify: `backend/app/notificaciones/events.py`, `backend/app/notificaciones/service.py`, `backend/app/infra/email.py`
- Test: `backend/tests/test_notificaciones.py`, `backend/tests/test_email_html.py` (nuevo)

**Interfaces:**
- Consumes: `construir_mensaje_completo` (Task 3); `Notificacion.cuerpo_html` (Task 1).
- Produces: `EmailSender.send(to: str, subject: str, body: str, body_html: str | None = None) -> None`; `render_email(subject: str, body: str, logo_cid: str, body_html: str | None = None) -> str`.

- [ ] **Step 1: Tests rojos del envío e idempotencia**

```python
def test_snapshots_preservan_html_y_whatsapp_plano(db):
    sol = _solicitud_notificable(
        db, "39123456", "ana-snapshot@example.com", "SNAP")
    alumno = db.get(Alumno, sol.alumno_id)
    db.add(Consentimiento(alumno_id=alumno.id, canal="whatsapp", aceptado=True))
    db.add(PlantillaEmail(evento="APROBADA", asunto="Aprobada",
        cuerpo="Hola {{alumno_nombre}}",
        cuerpo_html="<p>Hola <strong>{{alumno_nombre}}</strong></p>",
        updated_by="admin@face.unt.edu.ar"))
    db.commit()
    ids = publicar_evento(db, sol.id, "APROBADA", {})
    por_canal = {db.get(Notificacion, i).canal: db.get(Notificacion, i) for i in ids}
    assert por_canal["email"].cuerpo_html == "<p>Hola <strong>Ana</strong></p>"
    assert por_canal["whatsapp"].cuerpo_html is None
    assert por_canal["whatsapp"].cuerpo == "Hola Ana"
```

Crear `FakeSender.send(self,to,subject,body,body_html=None)` para las notificaciones con HTML; mantener prueba de FakeSender antiguo para notificaciones sin HTML. En test SMTP, monkeypatch `smtplib.SMTP` (y LOGO o fixture de imagen), capturar `EmailMessage` enviado: `get_body(preferencelist=("plain",))` contiene texto sin etiquetas, `get_body(preferencelist=("html",))` contiene `<strong>` y el encabezado institucional; sin HTML sigue escapando `<script>` como texto. Editar plantilla después de publicar y verificar que el cuerpo/HTML de la notificación ya creada no cambian; mismo evento/datos/version devuelve IDs idempotentes.

- [ ] **Step 2: Ejecutar rojo** — `... python -m pytest -q tests/test_notificaciones.py tests/test_email_html.py`, esperar `cuerpo_html` ausente en publicación o firma de sender.
- [ ] **Step 3: Implementar** — `publicar_evento` obtiene dict de `construir_mensaje_completo`; `payload` incluye `cuerpo_html`; al crear fila email guardar HTML renderizado, en WhatsApp guardar `None`. En `enviar_notificacion`, llamar `sender.send(..., row.cuerpo, row.cuerpo_html)` **solo si** email tiene HTML; si no, llamar la firma actual de tres argumentos (no rompe mocks ni senders existentes). `render_email` reutiliza TODO el contenedor HTML existente y cambia solo `{paragraphs}` por `body_html` ya validado si existe; evitar doble escape del formato y mantener `escape(subject)`. `EmailSender.send` conserva `msg.set_content(body)`, agrega HTML institucional con `add_alternative` y CID del logo tal como hoy. Otros emisores de email sin HTML conservan el comportamiento anterior.
- [ ] **Step 4: Ejecutar verde** — tests de notificaciones, email y plantillas; `... python -m pytest -q` completo desde `backend/`.
- [ ] **Step 5: Commit** — `git add backend/app/notificaciones/events.py backend/app/notificaciones/service.py backend/app/infra/email.py backend/tests/test_notificaciones.py backend/tests/test_email_html.py && git commit -m "feat(notificaciones): enviar HTML con alternativa de texto y snapshot"`.

### Task 5: Editor visual acotado y accesible

**Files:**
- Create: `frontend/src/app/admin/plantillas/editor-correo.component.ts`, `frontend/src/app/admin/plantillas/editor-correo.component.spec.ts`, `frontend/src/app/admin/plantillas/texto-a-html.ts`
- Modify: `frontend/package.json`, `frontend/package-lock.json`

**Interfaces:**
- Produces: standalone `EditorCorreoComponent`, `@Input() html: string`, `@Output() htmlChange = new EventEmitter<string>()`, método público `insertarVariable(token: string): void`, `obtenerHtml(): string`; `textoAHtml(texto: string): string` en `texto-a-html.ts`. `@Input() html` se carga una sola vez por instancia; parent `@for track evento` destruye/recrea por cambio de evento. `textoAHtml` escapa `&<>"'`, divide por líneas en blanco a `<p>` y convierte saltos simples a `<br>` antes de pasar texto legado al editor.

- [ ] **Step 1: Tests rojos del componente**

```typescript
const fixture = TestBed.createComponent(EditorCorreoComponent);
fixture.componentRef.setInput('html', '<p>Hola <strong>FACE</strong></p>');
fixture.detectChanges();
expect(fixture.nativeElement.querySelector('[role="toolbar"]')).toBeTruthy();
expect(fixture.nativeElement.querySelector('[contenteditable="true"]')).toBeTruthy();
fixture.componentInstance.insertarVariable('{{alumno_nombre}}');
expect(fixture.componentInstance.obtenerHtml()).toContain('{{alumno_nombre}}');
```

Agregar test de botones con `aria-label` (Negrita, Cursiva, Lista con viñetas, Lista numerada, Enlace), estado `aria-pressed`, enlace no HTTP(S) rechazado en UI, inserción en selección/posición del cursor y destrucción de `Editor` en `ngOnDestroy` para no dejar listeners. Testear HTML cargado con negrita.

- [ ] **Step 2: Ejecutar rojo** — instalar dependencias con `npm install @tiptap/core @tiptap/starter-kit @tiptap/extension-link` desde `frontend/`, luego Karma del spec; esperar falta de componente.
- [ ] **Step 3: Implementar componente** — inicializar `new Editor({ element: host.nativeElement, extensions: [StarterKit.configure({heading:false,blockquote:false,code:false,codeBlock:false,horizontalRule:false,strike:false,underline:false,link:false}), Link.configure({openOnClick:false,autolink:false,linkOnPaste:false,protocols:['http','https']})], content: html, onUpdate: ({editor}) => htmlChange.emit(editor.getHTML()) })` en `ngAfterViewInit`, y `editor.destroy()` en `ngOnDestroy`. En TipTap v3 StarterKit **incluye Link y Underline**: desactivar ambos antes de agregar Link personalizado para evitar extensión duplicada y formato extra. Para barra usar `editor.chain().focus().toggleBold().run()` (idem italic/bulletList/orderedList); en enlace pedir URL mediante control de formulario accesible o cuadro con etiqueta, validar `new URL(url)` + `http:`/`https:`, usar `setLink({href:url})` / `unsetLink`. Etiquetar toolbar y cada control, `aria-pressed` desde `editor.isActive`. `insertarVariable` usa `editor.chain().focus().insertContent(token).run()`; al hacer clic en chip preservar posición de selección con `mousedown.preventDefault` o restaurar posición antes de insertar. El contenido pegado se limita por el esquema del editor; servidor aplica su whitelist igualmente. En `texto-a-html.ts`:

```typescript
export function textoAHtml(texto: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  return texto.trim().split(/\n\s*\n/).filter(Boolean)
    .map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}
```
- [ ] **Step 4: Ejecutar verde** — Karma del spec y `npm run build`; ajustar API exacta de TipTap a la versión resuelta en lockfile sin introducir otros formatos.
- [ ] **Step 5: Commit** — `git add frontend/package.json frontend/package-lock.json frontend/src/app/admin/plantillas/editor-correo.component.ts frontend/src/app/admin/plantillas/editor-correo.component.spec.ts frontend/src/app/admin/plantillas/texto-a-html.ts && git commit -m "feat(plantillas): agregar editor visual accesible"`.

### Task 6: Integración con pantalla y preview real

**Files:**
- Modify: `frontend/src/app/admin/plantillas/admin-plantillas.service.ts`, `frontend/src/app/admin/plantillas/plantillas.component.ts`
- Test: `frontend/src/app/admin/plantillas/plantillas.component.spec.ts`

**Interfaces:**
- Consumes: `EditorCorreoComponent` (Task 5), `POST /admin/plantillas/{evento}/preview` (Task 3).
- Produces: `PlantillaEmail` con `cuerpo_html: string | null`; `guardar(evento, {asunto,cuerpo,cuerpo_html})`; `preview(evento, contenido)` retorna `{asunto,cuerpo,cuerpo_html}`. Mantener métodos públicos previos.

- [ ] **Step 1: Reemplazar el test viejo acoplado a `<textarea>` por tests rojos de flujo**

```typescript
const card: HTMLElement = fixture.nativeElement.querySelector('article');
const editor = card.querySelector('[contenteditable="true"]') as HTMLElement;
expect(editor).toBeTruthy();
const chip = Array.from(card.querySelectorAll('button.variable'))
  .find(b => b.textContent?.includes('alumno_nombre')) as HTMLButtonElement;
chip.click();
card.querySelector('form')!.dispatchEvent(new Event('submit'));
const put = http.expectOne(r =>
  r.url.endsWith('/admin/plantillas/OBSERVADA') && r.method === 'PUT');
expect(put.request.body.cuerpo_html).toContain('{{alumno_nombre}}');
```

También probar carga de plantilla antigua con `cuerpo_html:null` → editor inicializa párrafos escapados, barra ofrece teclado/etiquetas; preview POST usa el HTML del editor y renderiza `<strong>` de respuesta con datos de ejemplo sin enviar PUT; 422 en preview/guardar muestra error y no borra edición; inserción en asunto respeta campo activo. Actualizar fixture `respuesta` con `cuerpo_html:null`.

- [ ] **Step 2: Ejecutar rojo** — `CHROME_BIN=/tmp/opencode/chrome-nosandbox.sh npx ng test --watch=false --browsers=ChromeHeadless --include=src/app/admin/plantillas/plantillas.component.spec.ts` desde `frontend/`; esperar falta de editor/DTO/preview.
- [ ] **Step 3: Implementar integración** — `PlantillaEmail` y `guardar` admiten `cuerpo_html`; sumar `preview`. En la tarjeta sustituir textarea por `<app-editor-correo [html]="htmlInicial(p)" (htmlChange)="actualizarHtml(p.evento,$event)">` con `#editor` local por tarjeta; mantener `cuerpo` del form para API legacy pero al guardar con HTML enviar el texto plano inicial (servidor lo deriva y lo valida). Para plantillas antiguas `htmlInicial(p)` convierte texto escapado en párrafos; al pulsar variable si campoActivo es asunto usar lógica actual, si no llamar `editor.insertarVariable(...)` conservando selección. En vista previa invocar servicio POST con valores actuales y mostrar `cuerpo_html` de respuesta con `[innerHTML]` (Angular sanitizer; NO `bypassSecurityTrustHtml`), o texto con `white-space:pre-wrap` si null. No usar sustitución de variables en cliente como fuente de verdad. Evitar recrear editores al actualizar señales; usar un componente por evento.
- [ ] **Step 4: Ejecutar verde** — spec actualizado, Karma completo, `npm run build`; comprobar que botones de guardar/vista previa y límites de texto siguen funcionando.
- [ ] **Step 5: Commit** — `git add frontend/src/app/admin/plantillas/admin-plantillas.service.ts frontend/src/app/admin/plantillas/plantillas.component.ts frontend/src/app/admin/plantillas/plantillas.component.spec.ts && git commit -m "feat(plantillas): integrar editor y vista previa en administración"`.

### Task 7: Revisión final de contrato, seguridad y regresiones

**Files:**
- Modify (solo si los tests revelan lagunas): tests/backend y specs/frontend de las tareas anteriores.

**Interfaces:** API, persistencia y UI integradas; no agregar funcionalidades nuevas.

- [ ] **Step 1: Verificar contrato completo** — desde `backend/`, `DATABASE_URL=postgresql+psycopg://face:face@localhost:5433/face_test SECRET_KEY=x /tmp/opencode/face-venv-g/bin/python -m pytest -q`; comprobar todos verdes, especialmente `test_migraciones.py` (ALTER 0007), `test_plantillas.py`, `test_notificaciones.py` y `test_email_html.py`.
- [ ] **Step 2: Verificar frontend y build** — desde `frontend/`, `CHROME_BIN=/tmp/opencode/chrome-nosandbox.sh npx ng test --watch=false --browsers=ChromeHeadless` y `npm run build`; no aceptar warnings nuevos de Angular ni fallos TS.
- [ ] **Step 3: Revisión manual de seguridad** — enviar `cuerpo_html` con `<script>`, `onclick`, `<img onerror>`, `javascript:`, `data:` y `{{url_portal}}` en `href` por API con fixtures autenticados: HTML activo no debe llegar a DB/preview/SMTP; links inseguros y variables en href reciben 422. Verificar HTML sin formato anterior y `cuerpo_html=NULL` en notificación existente y correo multipart. Añadir tests automatizados si falta cobertura.
- [ ] **Step 4: Revisar árbol y diff** — `git diff --check`, `git status --short`, `git log --oneline -7`; registrar resultados y riesgos pendientes. **Antes de cada push pedir al usuario confirmación explícita de rama; no hacer push ni deploy por inferencia.**

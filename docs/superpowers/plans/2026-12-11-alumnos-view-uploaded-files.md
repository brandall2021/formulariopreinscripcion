# Preview Uploaded Files in Alumnos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let staff preview the currently uploaded files for each application from the expanded student detail in Alumnos.

**Architecture:** Add a lazy-loaded document section per application in `AdminAlumnosComponent`, using the existing `AuditoriaService.documentos()` and `.archivo()` endpoints. Preview the returned PDF/image blob inline, with per-request loading/error/empty states and object-URL cleanup; use the existing icon-only button component for the new actions.

**Tech Stack:** Angular 20 standalone components/signals, existing AuditoriaService/API, inline PDF/image preview, Jasmine/Karma.

**Spec:** `docs/superpowers/specs/2026-12-11-alumnos-view-uploaded-files-design.md`

## Global Constraints

- Show current, non-replaced files only; do not include historical versions.
- Keep existing role checks and backend routes; do not add an endpoint or dependency.
- Do not render object-storage keys in the UI.
- Use the existing icon-only button control and retain accessible names, tooltips, and 44×44 px targets.
- Support inline previews for PDF, JPEG, and PNG using the existing auditoría behavior.
- Revoke temporary object URLs when a preview closes, changes, or the component is destroyed.

## Review Focus

- A student with multiple applications must see only the files for the selected application; tested in Task 1.
- An application with no files must show a clear empty state; tested in Task 1.
- A storage 404 must show an error and not create a preview; tested in Task 1.
- An unsupported MIME type must not be embedded as an unsafe preview; tested in Task 1.
- Closing, switching, or destroying a preview must revoke its object URL; tested in Task 1.

---

### Task 1: Load and preview application files in Alumnos

**Files:**
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.spec.ts`

**Interfaces:**
- Consumes existing `AuditoriaService.documentos(solicitudId: number)` and `AuditoriaService.archivo(documentoId: number)`.
- Produces a per-request document cache plus `alternarDocumentos(solicitudId: number): void`, `reintentarCargaDocumentos(solicitudId: number): void`, `previsualizarDocumento(doc: DocumentoAuditoria): void`, and `cerrarVistaPrevia(): void` in `AdminAlumnosComponent`.
- New “Ver archivos” and “Ver archivo” actions use `IconActionButtonComponent` with contextual Spanish accessible labels.

- [ ] **Step 1: Write failing component tests**

Add these behavior tests:
- `muestra y previsualiza los archivos vigentes de cada solicitud`: assert each request gets its own metadata, type/order/version are visible, `object_key` is not, and a fetched PDF appears in an iframe.
- `muestra un estado vacío cuando la solicitud no tiene documentos`: flush `[]` and assert the empty copy.
- `permite reintentar cuando falla la carga de documentos`: fail the metadata request, assert an alert and retry, then flush a successful response.
- `muestra un error si el archivo no está disponible`: return 404 from the file endpoint and assert no preview is opened.
- `previsualiza imágenes y rechaza formatos no compatibles`: flush PNG and unsupported MIME blobs in separate requests; assert `<img>` for PNG and no embedded preview for the unsupported format.
- `libera las URL temporales al cerrar, cambiar o destruir la vista`: spy on `URL.revokeObjectURL` and assert cleanup for each lifecycle path.

- [ ] **Step 2: Run focused Alumnos tests and verify RED**

Run from `frontend/`: `npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/alumnos.component.spec.ts`

Expected: FAIL because Alumnos currently has no document-list state/actions or file preview.

- [ ] **Step 3: Implement lazy document loading and inline preview**

Inject `AuditoriaService` into `AdminAlumnosComponent`. Load and cache metadata only when the request's “Ver archivos” action is activated. Use the existing `DocumentoAuditoria` type and current-file endpoints; keep state keyed by `solicitud_id`. Render each current document's type, order, version, and status with icon-only actions. Reuse the auditoría preview pattern for PDF/image blobs and release object URLs on every close, replacement, and destruction path.

- [ ] **Step 4: Run focused Alumnos tests and verify GREEN**

Run from `frontend/`: `npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/alumnos.component.spec.ts`

Expected: PASS; each application loads independently, supported files preview inline, error/empty states are visible, and preview URLs are cleaned up.

- [ ] **Step 5: Run full frontend tests and production build**

Run from `frontend/`: `npm.cmd test -- --watch=false --browsers=ChromeHeadless`

Expected: all frontend tests PASS.

Run from `frontend/`: `npm.cmd run build`

Expected: production build succeeds without configured budget warnings.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/app/admin/alumnos/alumnos.component.ts frontend/src/app/admin/alumnos/alumnos.component.spec.ts docs/superpowers/specs/2026-12-11-alumnos-view-uploaded-files-design.md docs/superpowers/plans/2026-12-11-alumnos-view-uploaded-files.md
git commit -m "feat: preview uploaded files from student details"
```

# Legajo Single-Folder Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Download each exported legajo as `solicitud-{dni}-{nombres}-{apellido}.zip`, containing one named folder with all PDFs and `legajo.json`.

**Architecture:** The backend creates a normalized ASCII slug once and uses it for both the ZIP filename and its single root folder. It writes all PDFs flat into that folder, keeps manifest paths aligned, and disambiguates colliding PDF names. The backend sends the filename in `Content-Disposition`; CORS exposes only that header, and the frontend uses it when saving the blob.

**Tech Stack:** FastAPI, Python `zipfile`, SQLAlchemy, Angular 20 `HttpClient`, Jasmine/Karma.

**Spec:** `docs/superpowers/specs/2026-12-11-legajo-single-folder-design.md`

## Global Constraints

- Keep one browser download as a ZIP archive.
- Normalize DNI to digits; transliterate names to lowercase ASCII; replace runs of non-alphanumeric characters with one hyphen and trim edge hyphens. Use `sin-dni` / `sin-nombre` when a component is empty.
- Put all available PDFs and `legajo.json` directly in the single root folder.
- Keep manifest file paths aligned with ZIP entries and retain missing-file records.
- Avoid overwriting same-type/version files with deterministic collision-safe names.
- Do not change access rules, exported data, object-storage reads, missing-file handling, API route, or add dependencies.

## Review Focus

- Names with accents, punctuation, or path separators and empty name parts must produce a safe ZIP/folder name; tested in Task 1.
- Two documents with the same type and version-derived filename must both survive with stable distinct paths; tested in Task 1.
- A missing MinIO object must stay absent from the ZIP while its manifest entry remains; tested in Task 1.
- Cross-origin frontend code must be able to read only the `Content-Disposition` filename header; tested in Task 1.
- The CSV export and other callers of `ApiService.descargar` must keep their existing filenames and behavior; tested in Task 2.

---

### Task 1: Generate a single-folder ZIP with a server-provided name

**Files:**
- Modify: `backend/app/auditorias/legajo.py`
- Modify: `backend/app/auditorias/router.py`
- Modify: `backend/app/main.py`
- Modify: `backend/tests/test_auditorias.py`

**Interfaces:**
- Produces `nombre_base_legajo(alumno: Alumno) -> str`, returning the normalized ASCII stem `solicitud-{dni}-{nombres}-{apellido}`.
- `crear_legajo(db, store, alumno)` continues returning a seeked `SpooledTemporaryFile`; ZIP entries now live under `{stem}/`.
- The legajo endpoint sets `Content-Disposition: attachment; filename="{stem}.zip"`.
- CORS exposes `Content-Disposition` to the configured frontend origin.

- [ ] **Step 1: Write failing backend tests**

Add a route/service test named `test_legajo_zip_usa_una_carpeta_plana_y_resuelve_colisiones` that asserts a student named María José O'Connor/Sur with DNI `32.123.456` produces the stem `solicitud-32123456-maria-jose-o-connor-sur` and:
- ZIP contains `{stem}/legajo.json` and every available PDF directly under `{stem}/`, with no nested request/document directories;
- duplicate document filenames are retained under deterministic distinct names and every manifest `archivo` path points to the matching ZIP entry;
- a missing `NoSuchKey` object remains absent and is represented in the manifest.

Add `test_nombre_base_legajo_maneja_componentes_vacios` for the `sin-dni` and `sin-nombre` fallbacks.

Update `test_superadmin_puede_exportar_legajo` to use the application with its real CORS middleware and assert the server filename and that an allowed cross-origin response exposes `Content-Disposition`.

- [ ] **Step 2: Run backend regression tests and verify RED**

Run from `backend/`: `python -m pytest tests/test_auditorias.py::test_legajo_zip_usa_una_carpeta_plana_y_resuelve_colisiones tests/test_auditorias.py::test_nombre_base_legajo_maneja_componentes_vacios tests/test_superadmin_puede_exportar_legajo -q`

Expected: FAIL because the current ZIP uses nested request/document paths and the route does not supply the requested filename/header exposure.

- [ ] **Step 3: Implement normalized naming, flat ZIP entries, and CORS header exposure**

In `legajo.py`, use the produced slug for the root folder and place `legajo.json` there. Preserve existing filenames unless a collision occurs; then append `-doc-{documento_id}` before the extension, followed by a deterministic numeric suffix if still needed. Store each actual entry path in the corresponding manifest version.

In `router.py`, use the same slug for the response filename. In `main.py`, add only `Content-Disposition` to CORS `expose_headers`.

- [ ] **Step 4: Run the backend regression tests and verify GREEN**

Run from `backend/`: `python -m pytest tests/test_auditorias.py::test_legajo_zip_usa_una_carpeta_plana_y_resuelve_colisiones tests/test_auditorias.py::test_nombre_base_legajo_maneja_componentes_vacios tests/test_superadmin_puede_exportar_legajo -q`

Expected: PASS; ZIP names, flat entries, collision handling, manifest paths, missing-object behavior, and the exposed response header match the assertions.

- [ ] **Step 5: Commit the backend ZIP and filename response**

```bash
git add docs/superpowers/specs/2026-12-11-legajo-single-folder-design.md docs/superpowers/plans/2026-12-11-legajo-single-folder.md backend/app/auditorias/legajo.py backend/app/auditorias/router.py backend/app/main.py backend/tests/test_auditorias.py
git commit -m "feat: package legajo in a single named folder"
```

### Task 2: Save the frontend download using the response filename

**Files:**
- Modify: `frontend/src/app/core/api.service.ts`
- Modify: `frontend/src/app/auditoria/auditoria.service.ts`
- Modify: `frontend/src/app/auditoria/exportaciones/exportaciones.component.ts`
- Modify: `frontend/src/app/auditoria/exportaciones/exportaciones.component.spec.ts`

**Interfaces:**
- Produces `ApiService.descargarRespuesta(path: string): Observable<HttpResponse<Blob>>`; existing `descargar(path)` remains unchanged.
- `AuditoriaService.legajo(solicitudId)` consumes `descargarRespuesta` and returns the full response.
- `ExportacionesComponent.exportarLegajo` saves the response body with the filename from `Content-Disposition`, falling back to `legajo-solicitud-{id}.zip` if absent.

- [ ] **Step 1: Write a failing frontend test**

Add `descarga el legajo con el nombre enviado por el servidor`. Flush the legajo request with a ZIP blob and `Content-Disposition: attachment; filename="solicitud-32123456-maria-lopez.zip"`; assert the generated download anchor uses that filename. Keep the CSV export test asserting `listado-auditoria.csv`.

- [ ] **Step 2: Run the focused frontend test and verify RED**

Run from `frontend/`: `npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/auditoria/exportaciones/exportaciones.component.spec.ts`

Expected: FAIL because `ApiService.descargar` currently discards response headers and the component saves a fixed ID-based filename.

- [ ] **Step 3: Implement response-header filename handling**

Add a response-observing download method without changing existing download callers. Use it for legajos; read the exposed `Content-Disposition` filename and pass it with the blob to `guardarArchivo`, retaining the stated fallback.

- [ ] **Step 4: Run the focused frontend test and verify GREEN**

Run from `frontend/`: `npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/auditoria/exportaciones/exportaciones.component.spec.ts`

Expected: PASS; the ZIP uses the backend filename and CSV export behavior remains unchanged.

- [ ] **Step 5: Commit frontend response-filename handling**

```bash
git add frontend/src/app/core/api.service.ts frontend/src/app/auditoria/auditoria.service.ts frontend/src/app/auditoria/exportaciones/exportaciones.component.ts frontend/src/app/auditoria/exportaciones/exportaciones.component.spec.ts
git commit -m "feat: use server filename for legajo downloads"
```

### Final Verification

- [ ] Run the full backend suite from `backend/`: `python -m pytest -q` — all tests pass.
- [ ] Run the full frontend suite from `frontend/`: `npm.cmd test -- --watch=false --browsers=ChromeHeadless` — all tests pass.
- [ ] Run the production frontend build from `frontend/`: `npm.cmd run build` — succeeds without configured budget warnings.
- [ ] Run `git diff --check`.

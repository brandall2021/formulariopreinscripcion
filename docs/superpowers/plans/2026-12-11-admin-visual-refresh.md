# Admin Visual Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every Administración screen a coherent visual system, emphasize frequent operational work, and make the dashboard summary easier to scan.

**Architecture:** Add admin-scoped tokens and shared layout classes beneath `.admin-shell`, leaving public/portal styling and brand tokens unchanged. Migrate admin pages in related groups to the shared page-header, panel, toolbar, and table patterns while preserving each page's content and behavior.

**Tech Stack:** Angular 20 standalone components, SCSS, Jasmine/Karma, existing FACE design tokens.

**Spec:** `docs/superpowers/specs/2026-12-11-admin-visual-refresh-design.md`

## Global Constraints

- Keep the existing FACE colors and typography: navy `#1f3763`, red `#e30613`, gold `#d9a928`, ink `#172033`, surface `#ffffff`, divider `#e5e7eb`, Inter.
- Scope new visual rules to `.admin-shell` / `.admin-content`; do not restyle the student or public portals.
- Keep routes, roles, API requests, form validation, actions, and visible status/error copy unchanged.
- Preserve visible focus and touch targets of at least `44 × 44 px`.
- Retain Alumnos icon-only actions with accessible labels and tooltips.
- Support narrow viewports without clipping primary actions, filters, or table content.

## Review Focus

- At widths around 320–390 px, the sidebar, filters, tables, and action controls must remain reachable; checked in the layout and operations-page tests plus browser review.
- Admin, auditor, and superadmin must keep their current menu visibility and permissions; checked in `admin-layout.component.spec.ts`.
- Empty, loading, success, and error states must remain distinct and readable after panel restyling; checked in page component specs.
- Long names, email addresses, and template content must wrap without widening the layout; checked in Alumnos, Users, and Plantillas tests and browser review.
- Focus indicators and 44×44 px controls must remain visible in shared navigation and actions; checked in layout and Alumnos tests.

---

### Task 1: Establish the admin visual foundation

**Files:**
- Modify: `frontend/src/styles.scss`
- Modify: `frontend/src/app/admin/layout/admin-layout.component.ts`
- Modify: `frontend/src/app/admin/layout/admin-layout.component.spec.ts`
- Modify: `frontend/src/app/admin/layout/admin-layout.component.ts`
- Modify: `frontend/src/app/admin/layout/admin-layout.component.spec.ts`
- Create: `docs/superpowers/specs/2026-12-11-admin-visual-refresh-design.md`
- Create: `docs/superpowers/plans/2026-12-11-admin-visual-refresh.md`

**Interfaces:**
- Produces admin-scoped variables `--admin-gap: 24px`, `--admin-radius: 12px`, `--admin-panel: #ffffff`, `--admin-panel-muted: #f3f6fa`, `--admin-border: #e5e7eb`, and `--admin-shadow`.
- Produces reusable classes scoped under `.admin-content`: `.admin-page`, `.admin-page-header`, `.admin-page-title`, `.admin-page-intro`, `.admin-panel`, `.admin-toolbar`, `.admin-table-wrap`, and `.admin-table`.
- Keeps the existing `.admin-shell`, `.admin-sidebar`, `#admin-nav`, and `#admin-content` semantics.

- [ ] **Step 1: Write the failing admin visual-foundation test**

Add `usa tokens y estructura visual propios de administración` to
`admin-layout.component.spec.ts`. Assert the admin shell defines
`--admin-gap: 24px` and `--admin-radius: 12px`, the content region has the
`.admin-content` class, and the sidebar computed radius is `12px`. Preserve and
run the existing menu role/mobile tests.

- [ ] **Step 2: Run layout tests and verify RED**

Run from `frontend/`:
`npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/layout/admin-layout.component.spec.ts`

Expected: FAIL because the admin-scoped tokens and shared visual classes do not yet exist.

- [ ] **Step 3: Implement admin-scoped shell and shared classes**

Add the variables under `.admin-shell`, refine sidebar/content spacing and
desktop/mobile layout in `admin-layout.component.ts`, and define the shared
page, panel, toolbar, and table styles under `.admin-content` in `styles.scss`.
Do not alter root tokens or selectors used outside Administration.

- [ ] **Step 4: Run layout tests and verify GREEN**

Run from `frontend/`:
`npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/layout/admin-layout.component.spec.ts`

Expected: PASS; visual tokens are scoped to Administration and existing roles,
active links, skip link, and mobile menu behavior remain intact.

- [ ] **Step 5: Commit the foundation**

```bash
git add docs/superpowers/specs/2026-12-11-admin-visual-refresh-design.md docs/superpowers/plans/2026-12-11-admin-visual-refresh.md frontend/src/styles.scss frontend/src/app/admin/layout/admin-layout.component.ts frontend/src/app/admin/layout/admin-layout.component.spec.ts
git commit -m "feat: add shared admin visual foundation"
```

### Task 2: Refresh dashboard and operational workspaces

**Files:**
- Modify: `frontend/src/app/admin/dashboard/dashboard.component.ts`
- Modify: `frontend/src/app/admin/dashboard/dashboard.component.spec.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.spec.ts`
- Modify: `frontend/src/app/auditoria/pendientes/pendientes.component.ts`
- Modify: `frontend/src/app/auditoria/pendientes/pendientes.component.spec.ts`
- Modify: `frontend/src/app/auditoria/historial/historial.component.ts`
- Modify: `frontend/src/app/auditoria/historial/historial.component.spec.ts`
- Modify: `frontend/src/app/auditoria/exportaciones/exportaciones.component.ts`
- Modify: `frontend/src/app/auditoria/exportaciones/exportaciones.component.spec.ts`

**Interfaces:**
- Consumes Task 1's `.admin-page`, `.admin-page-header`, `.admin-page-title`, `.admin-page-intro`, `.admin-panel`, `.admin-toolbar`, `.admin-table-wrap`, and `.admin-table` classes and scoped tokens.
- Produces consistent operational-page headers, filter/toolbars, data tables, KPI panels, status/error/empty states, and responsive wrapping without changing actions or data.

- [ ] **Step 1: Write failing shared-pattern assertions for operational pages**

In the affected component specs, assert each screen renders the shared page
header/panel/table structure and that filters, status text, and existing actions
remain visible. Add long labels/values to the responsive cases and assert the
admin view does not gain horizontal overflow at a `390px` viewport. In Alumnos,
assert its icon-action buttons remain icon-only, named, and at least `44 × 44 px`.

- [ ] **Step 2: Run the focused operational-page tests and verify RED**

Run from `frontend/`:
`npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/dashboard/dashboard.component.spec.ts --include src/app/admin/alumnos/alumnos.component.spec.ts --include src/app/auditoria/pendientes/pendientes.component.spec.ts --include src/app/auditoria/historial/historial.component.spec.ts --include src/app/auditoria/exportaciones/exportaciones.component.spec.ts`

Expected: FAIL because the screens have not adopted the shared classes and
visual assertions yet.

- [ ] **Step 3: Migrate dashboard and operational screens to the shared patterns**

Use a clear page header and grouped panels. Keep dashboard KPIs before its
charts; keep search/filter controls adjacent to their result tables; make long
cell values wrap and tables scroll or adapt on narrow screens. Preserve all
existing API bindings, actions, statuses, role checks, and icon-only Alumnos
controls.

- [ ] **Step 4: Run the focused operational-page tests and verify GREEN**

Run the same focused command from Step 2.

Expected: PASS; the shared visual hierarchy is present and all existing
operational content/actions remain available.

- [ ] **Step 5: Commit operational screens**

```bash
git add frontend/src/app/admin/dashboard frontend/src/app/admin/alumnos frontend/src/app/auditoria/pendientes frontend/src/app/auditoria/historial frontend/src/app/auditoria/exportaciones
git commit -m "feat: refresh admin operational screens"
```

### Task 3: Refresh audit detail and management screens

**Files:**
- Modify: `frontend/src/styles.scss`
- Modify: `frontend/src/app/auditoria/detalle/detalle.component.ts`
- Modify: `frontend/src/app/auditoria/detalle/detalle.component.spec.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.spec.ts`
- Modify: `frontend/src/app/admin/plantillas/plantillas.component.ts`
- Modify: `frontend/src/app/admin/plantillas/plantillas.component.spec.ts`
- Modify: `frontend/src/app/admin/plantillas/editor-correo.component.ts`
- Modify: `frontend/src/app/admin/plantillas/editor-correo.component.spec.ts`

**Interfaces:**
- Consumes the same Task 1 shared classes and admin-scoped variables.
- Produces consistent document-preview panels, account-management tables/forms, and email-template editing panels; preserves all existing permission checks, preview behavior, validation, and save actions.

- [x] **Step 1: Write failing shared-pattern assertions for detail and management screens**

In the affected component specs, assert the page header/panel structure is
present and existing preview, user-role, template-validation, save, and error
states remain visible. Include a long email/template-content fixture and assert
it wraps without creating horizontal overflow at `390px`. Assert `data-user-action`
and editor-toolbar controls have a computed minimum height of `44px`.

- [x] **Step 2: Run focused detail and management tests and verify RED**

Run from `frontend/`:
`npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/auditoria/detalle/detalle.component.spec.ts --include src/app/admin/users/admin-users.component.spec.ts --include src/app/admin/plantillas/plantillas.component.spec.ts --include src/app/admin/plantillas/editor-correo.component.spec.ts --include src/app/admin/layout/admin-layout.component.spec.ts`

Expected: FAIL because these screens have not adopted the shared classes and
visual assertions yet.

- [x] **Step 3: Migrate detail and management screens to the shared patterns**

Use the common page-header and panel styles; maintain editor readability, status
contrast, and content wrapping. Preserve existing forms, role logic, audit
decisions, template validation, network requests, and outputs.
Scope `44px` minimum targets to admin actions, submenu links, and template-editor
toolbar buttons beneath `.admin-shell` / `.admin-content`; round the rich-text
surface consistently with the nested panel design.

- [x] **Step 4: Run focused detail and management tests and verify GREEN**

Run the same focused command from Step 2.

Expected: PASS; the shared hierarchy is applied without changing existing
management or audit behavior.

- [x] **Step 5: Commit detail and management screens**

```bash
git add frontend/src/styles.scss frontend/src/app/admin/layout frontend/src/app/auditoria/detalle frontend/src/app/admin/users frontend/src/app/admin/plantillas
git commit -m "feat: refresh admin detail and management screens"
```

### Final Verification

- [x] Run the full frontend suite from `frontend/`: `npm.cmd test -- --watch=false --browsers=ChromeHeadless` — all tests pass.
- [x] Run the production frontend build from `frontend/`: `npm.cmd run build` — succeeds without configured budget warnings.
- [x] Inspect the Admin dashboard, Alumnos, Auditoría, Usuarios, and Plantillas at desktop and narrow mobile widths; confirm no horizontal clipping and visible focus.
- [x] Run `git diff --check`.

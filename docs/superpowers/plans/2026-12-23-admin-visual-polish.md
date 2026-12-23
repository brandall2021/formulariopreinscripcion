# FACE Administration Visual Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refine the existing FACE administration UI so staff can scan work queues, identify status, and act consistently across the admin screens without changing application behavior.

**Architecture:** Keep Angular 20 standalone components and SCSS. The source was refreshed from `origin/master` at `50a82dd`, which already contains Operations, Convocatorias, Blocks, and shared visual primitives. Reuse those existing components/classes and refine current admin routes in page groups. The screenshot descriptions in the spec replace the original attachments for workers; do not add new product modules.

**Tech Stack:** Angular 20, SCSS, Jasmine/Karma, existing ChromeHeadless test setup.

**Spec:** `docs/superpowers/specs/2026-12-23-admin-visual-polish-design.md`

## Global Constraints

- Preserve FACE identity: navy `#1f3763`, red `#e30613`, gold `#d9a928`, ink `#172033`, surface `#ffffff`, background `#f8fafc`, divider `#e5e7eb`, Inter.
- Scope shared visual rules to `.admin-shell` / `.admin-content`; do not restyle the student or public portals.
- Keep routes, roles, API requests, form validation, actions, business decisions, and visible status/error copy unchanged.
- Preserve visible focus, keyboard navigation, and touch targets of at least `44 × 44 px`.
- Retain Alumnos icon-only actions with accessible labels and tooltips.
- Keep narrow viewports usable without clipping primary actions, filters, or table content.
- Do not add a visual library, routes, or modules; the Operations and Convocatorias routes already exist in the refreshed source.

## Review Focus

- **320–390 px viewport:** sidebar, filters, tables, and primary actions remain reachable without page-level horizontal overflow. Test in the layout and operational-page specs.
- **Role changes:** admin, auditor, and superadmin retain their existing menu visibility and routes. Test in `admin-layout.component.spec.ts`.
- **Long content:** long student names/emails, audit reasons, and template text wrap without widening the page. Test in Alumnos, Auditoría, Usuarios, and Plantillas specs.
- **Async states:** loading, empty, success, and error content remain distinct and readable after layout changes. Test in affected page specs.
- **Keyboard/accessibility:** focus stays visible, icon-only student actions keep accessible names, and action targets remain at least 44×44 px. Test in layout and Alumnos specs.

---

### Task 1: Clarify secondary-action contrast on light admin surfaces

**Files:**
- Create: `docs/superpowers/specs/2026-12-23-admin-visual-polish-design.md`
- Create: `docs/superpowers/plans/2026-12-23-admin-visual-polish.md`
- Modify: `frontend/src/styles.scss` (admin-content scope only)
- Test: `frontend/src/app/admin/convocatorias/convocatorias.component.spec.ts`
- Test: `frontend/src/app/admin/plantillas/plantillas.component.spec.ts`
- Test: `frontend/src/app/admin/layout/admin-layout.component.spec.ts`

**Interfaces:**
- Consumes the existing `.admin-content`, `.button`, and `.button-ghost` styles.
- Produces a readable secondary action on light surfaces: white/light background, navy text, and a visible navy border. The existing white sidebar remains unchanged.
- Does not alter action labels, routes, or click handlers.

- [ ] **Step 1: Add failing contrast assertions**

In the Convocatorias and Plantillas specs, assert that the existing header
action “Administrar bloques y materias” and preview action have a light
computed background, navy foreground, and visible contrasting border. Also
assert the existing “Salir” control retains readable contrast and the white sidebar remains unchanged.

- [ ] **Step 2: Run focused tests and verify RED**

Run from `frontend/`:
`npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/convocatorias/convocatorias.component.spec.ts --include src/app/admin/plantillas/plantillas.component.spec.ts --include src/app/admin/layout/admin-layout.component.spec.ts`

Expected: the light-surface ghost actions fail contrast/border assertions while
existing behavior tests pass.

- [ ] **Step 3: Add a context-scoped secondary-action rule**

In `frontend/src/styles.scss`, scope the light-surface treatment beneath
`.admin-content`; do not change the global `.button-ghost` rule or the public
portal, and preserve the existing white sidebar.

- [ ] **Step 4: Run the focused tests and verify GREEN**

Run the same focused command from Step 2.

Expected: light-surface controls have distinguishable text/background/border;
sidebar action styling is unchanged.

- [ ] **Step 5: Commit the contrast fix**

```bash
git add frontend/src/styles.scss frontend/src/app/admin/convocatorias/convocatorias.component.spec.ts frontend/src/app/admin/plantillas/plantillas.component.spec.ts frontend/src/app/admin/layout/admin-layout.component.spec.ts
git add docs/superpowers/specs/2026-12-23-admin-visual-polish-design.md docs/superpowers/plans/2026-12-23-admin-visual-polish.md
git commit -m "fix: improve contrast for admin secondary actions"
```

### Task 2: Polish operational pages and data tables

**Files:**
- Modify: `frontend/src/app/admin/dashboard/dashboard.component.ts`
- Test: `frontend/src/app/admin/dashboard/dashboard.component.spec.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.ts`
- Test: `frontend/src/app/admin/alumnos/alumnos.component.spec.ts`
- Modify: `frontend/src/app/admin/operaciones/dashboard-operativo.component.ts`
- Test: `frontend/src/app/admin/operaciones/dashboard-operativo.component.spec.ts`
- Modify: `frontend/src/app/admin/operaciones/alumnos-operaciones.component.ts`
- Create/Test: `frontend/src/app/admin/operaciones/alumnos-operaciones.component.spec.ts`
- Modify: `frontend/src/app/admin/operaciones/auditoria-acciones.component.ts`
- Test: `frontend/src/app/admin/operaciones/auditoria-acciones.component.spec.ts`
- Modify: `frontend/src/app/admin/operaciones/cambio-bloque.component.ts`
- Create/Test: `frontend/src/app/admin/operaciones/cambio-bloque.component.spec.ts`
- Modify: `frontend/src/app/auditoria/pendientes/pendientes.component.ts`
- Test: `frontend/src/app/auditoria/pendientes/pendientes.component.spec.ts`
- Modify: `frontend/src/app/auditoria/historial/historial.component.ts`
- Test: `frontend/src/app/auditoria/historial/historial.component.spec.ts`
- Modify: `frontend/src/app/auditoria/exportaciones/exportaciones.component.ts`
- Test: `frontend/src/app/auditoria/exportaciones/exportaciones.component.spec.ts`

**Interfaces:**
- Consumes Task 1’s admin secondary-action treatment and the existing
  `PageHeaderComponent`, `FeedbackStateComponent`, status, responsive table, and
  admin panel patterns.
- Produces consistent page headers, filters, status presentation, data rows,
  empty/error states, and responsive wrapping for dashboard, student operations,
  block transfer, action audit, Alumnos, and document-audit queues.
- Preserves the current APIs, event handlers, filter values, row actions, and role visibility.

- [ ] **Step 1: Add failing operational-page visual assertions**

Add/extend specs to verify:

1. each page has one clear heading and its existing action/filter controls;
2. filters stay visible, reachable, and adjacent to results at actual 390px and
   320px viewports without page-level overflow (filter business behavior is
   preserved, not changed);
3. long names, emails, reasons, statuses, and dates wrap/scroll inside the table;
4. existing loading/error/empty states, role-gated actions, and pagination stay visible;
5. Alumnos icon-action buttons retain labels and 44×44px targets; block-transfer
   form labels and actions remain keyboard reachable.

- [ ] **Step 2: Run focused operational-page tests and verify RED**

Run from `frontend/`:
`npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/dashboard/dashboard.component.spec.ts --include src/app/admin/alumnos/alumnos.component.spec.ts --include src/app/admin/operaciones/dashboard-operativo.component.spec.ts --include src/app/admin/operaciones/alumnos-operaciones.component.spec.ts --include src/app/admin/operaciones/auditoria-acciones.component.spec.ts --include src/app/admin/operaciones/cambio-bloque.component.spec.ts --include src/app/auditoria/pendientes/pendientes.component.spec.ts --include src/app/auditoria/historial/historial.component.spec.ts --include src/app/auditoria/exportaciones/exportaciones.component.spec.ts`

Expected: new assertions fail because the desired visual structure/wrapping has not yet been applied.

- [ ] **Step 3: Refine the operational page templates and component styles**

Use the existing `.admin-page`, shared page headers, panels, filter groups,
feedback states, and responsive table wrappers consistently. Match the
spec’s documented filter-first hierarchy and readable actions in the
existing Operations routes, without changing block-transfer calculations,
filters, permissions, or API behavior.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run the focused operational-page command from Step 2.

Expected: all new assertions pass. Record any pre-existing focused failures by
name and distinguish them from regressions; the upstream baseline already has
known test debt documented in the SDD ledger.

- [ ] **Step 5: Commit operational pages**

```bash
git add frontend/src/app/admin/dashboard frontend/src/app/admin/alumnos frontend/src/app/auditoria/pendientes frontend/src/app/auditoria/historial frontend/src/app/auditoria/exportaciones
git add frontend/src/app/admin/operaciones
git commit -m "feat: polish FACE admin work tables"
```

### Task 3: Polish Convocatorias, Bloques, Plantillas, Usuarios, and audit detail

**Files:**
- Modify: `frontend/src/app/admin/convocatorias/convocatorias.component.ts`
- Test: `frontend/src/app/admin/convocatorias/convocatorias.component.spec.ts`
- Modify: `frontend/src/app/admin/convocatorias/bloque-editor.component.ts`
- Test: `frontend/src/app/admin/convocatorias/bloque-editor.component.spec.ts`
- Modify: `frontend/src/app/admin/plantillas/plantillas.component.ts`
- Test: `frontend/src/app/admin/plantillas/plantillas.component.spec.ts`
- Modify: `frontend/src/app/admin/plantillas/editor-correo.component.ts`
- Test: `frontend/src/app/admin/plantillas/editor-correo.component.spec.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.ts`
- Test: `frontend/src/app/admin/users/admin-users.component.spec.ts`
- Modify: `frontend/src/app/auditoria/detalle/detalle.component.ts`
- Test: `frontend/src/app/auditoria/detalle/detalle.component.spec.ts`

**Interfaces:**
- Consumes Task 1’s secondary-action contrast and the existing page-header,
  responsive-table, status-badge, feedback-state, and admin-panel patterns.
- Produces clearer Convocatorias/Bloques forms and status tables plus consistent
  template/user/audit-detail surfaces without changing saves, validation,
  previews, quotas, roles, or audit decisions.

- [ ] **Step 1: Add failing management-page visual assertions**

Add/extend tests to verify:

1. Convocatorias create/edit form, active/inactive table states, and Blocks
   management link are visually distinct and readable at 390px;
2. block capacity/form values and actions remain visible and keyboard reachable;
3. template editor separates subject, body, variables, preview, save action, and
   last-edited metadata; long content wraps without page overflow;
4. user email/roles/statuses and success/error/loading states remain distinct;
5. audit detail keeps decision, reason, document preview, and existing actions
   visible; targets remain accessible.

- [ ] **Step 2: Run focused management-page tests and verify RED**

Run from `frontend/`:
`npm.cmd test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/convocatorias/convocatorias.component.spec.ts --include src/app/admin/convocatorias/bloque-editor.component.spec.ts --include src/app/admin/plantillas/plantillas.component.spec.ts --include src/app/admin/plantillas/editor-correo.component.spec.ts --include src/app/admin/users/admin-users.component.spec.ts --include src/app/auditoria/detalle/detalle.component.spec.ts`

Expected: added visual assertions fail before component styling is refined.

- [ ] **Step 3: Refine the management pages using the shared hierarchy**

Refine form/panel hierarchy and action contrast while keeping business fields,
capacity values, preview behavior, role checks, and document-decision flow
unchanged. Retain the FACE palette and Inter typography.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run the focused management-page command from Step 2.

Expected: all new assertions pass. Record any pre-existing focused failures by
name and distinguish them from regressions; the upstream baseline already has
known test debt documented in the SDD ledger.

- [ ] **Step 5: Commit management-page polish**

```bash
git add frontend/src/app/admin/convocatorias frontend/src/app/admin/plantillas frontend/src/app/admin/users frontend/src/app/auditoria/detalle
git commit -m "feat: polish FACE admin configuration pages"
```

### Task 4: Final visual and regression verification

**Files:**
- No planned source changes; fix only issues uncovered by verification under the relevant component task.

**Interfaces:**
- Consumes the complete admin visual polish.
- Produces verified desktop and narrow-screen behavior with the existing operations intact.

- [ ] **Step 1: Run the full frontend suite**

Run from `frontend/`:
`npm.cmd test -- --watch=false --browsers=ChromeHeadless`

Expected: report the full result and compare failures against the known
`origin/master` baseline at `50a82dd` (32 failures of 196 tests before this
work). Do not claim a green suite if pre-existing failures remain, and
investigate any failure that is new or attributable to this branch.

- [ ] **Step 2: Run the production frontend build**

Run from `frontend/`:
`npm.cmd run build`

Expected: Angular production build succeeds.

- [ ] **Step 3: Inspect the existing admin routes in browser**

Inspect Tablero, Alumnos, Auditoría (Pendientes, Historial, Exportaciones,
Detalle), Operaciones (Dashboard, Alumnos, Cambio de bloque, Auditoría),
Convocatorias, Bloques, Usuarios, and Plantillas at 1440px and 390px widths.
Confirm focus indicators, role-filtered navigation, no clipped primary actions,
readable empty/error states, visible contrast for actions on light surfaces, and
no change to the public/student portal.

- [ ] **Step 4: Check patch formatting and commit**

Run from repository root: `git diff --check`.
Expected: no whitespace errors; all visual source changes are committed in their task commits.

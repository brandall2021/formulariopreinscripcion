# Rediseño visual institucional FACE-UNT Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the public portal, student flow, and administration UI with a shared conservative FACE-UNT visual system while preserving all business behavior, permissions, routes, API contracts, and data.

**Architecture:** Establish global design tokens and presentational shared components first, then migrate the public shell, student stepper/forms, and admin shell/tables/forms screen by screen. Components receive inputs and emit events only; services, guards, HTTP requests, and domain validation remain in existing feature components/services.

**Tech Stack:** Angular 20, TypeScript, standalone components, SCSS, Jasmine/Karma, existing Angular Router and `ApiService`.

**Spec:** `docs/superpowers/specs/2026-12-22-redesign-visual-face-design.md`

## Global Constraints

- Se adopta un enfoque conservador institucional: se conserva el logo, el azul FACE y el rojo institucional.
- No cambiar reglas de negocio, permisos, estados o contratos API.
- No cambiar modelos, migraciones o estructura de base de datos.
- No incorporar una dependencia de componentes visuales externa.
- Estos componentes no contendrán servicios, reglas de negocio ni llamadas HTTP.
- El contraste deberá cumplir WCAG AA.
- Las áreas táctiles tendrán al menos 44 px de alto.
- No se introducirán scrolls horizontales en el documento completo.
- Verificar que no cambian requests HTTP, rutas, permisos ni datos.

---

## File Map

- Modify `frontend/src/styles.scss`: tokens, base controls, responsive primitives, focus and semantic states.
- Create `frontend/src/app/shared/page-header.component.ts`: reusable title/description/actions.
- Create `frontend/src/app/shared/status-badge.component.ts`: semantic status labels.
- Create `frontend/src/app/shared/action-button.component.ts`: visual action variants and accessible icon labels.
- Create `frontend/src/app/shared/feedback-state.component.ts`: loading, empty and error states.
- Create `frontend/src/app/shared/progress-stepper.component.ts`: student workflow steps.
- Create `frontend/src/app/shared/form-section.component.ts`: grouped form presentation.
- Create `frontend/src/app/shared/responsive-table.component.ts`: table wrapper/presentation primitives.
- Create `frontend/src/app/shared/confirm-dialog.component.ts`: accessible confirmation presentation.
- Modify `frontend/src/app/app.html`: public shell/header/footer structure.
- Modify `frontend/src/app/app.scss`: public shell component styles.
- Modify `frontend/src/app/admin/layout/admin-layout.component.ts`: grouped sidebar, icons, active states and mobile menu focus.
- Modify public/login/consulta components: shared headers, cards and feedback states.
- Modify portal components under `frontend/src/app/portal/`: stepper, form sections, cards, responsive controls and navigation.
- Modify admin components under `frontend/src/app/admin/` and `frontend/src/app/auditoria/`: page headers, tables, badges, filters, empty/loading/error states.
- Add or update each affected component spec beside its component.

---

### Task 1: Establish global visual tokens and primitives

**Files:**
- Modify: `frontend/src/styles.scss`
- Create: `frontend/src/app/shared/page-header.component.ts`
- Create: `frontend/src/app/shared/status-badge.component.ts`
- Create: `frontend/src/app/shared/action-button.component.ts`
- Create: `frontend/src/app/shared/feedback-state.component.ts`
- Create: `frontend/src/app/shared/form-section.component.ts`
- Create: `frontend/src/app/shared/responsive-table.component.ts`
- Create: `frontend/src/app/shared/confirm-dialog.component.ts`
- Test: specs beside every new shared component

**Interfaces:**
- `PageHeaderComponent` accepts `title`, optional `description`, and projects actions.
- `StatusBadgeComponent` accepts `label` and semantic `variant`.
- `ActionButtonComponent` accepts `variant`, `icon`, `label`, `disabled`, and emits click.
- `FeedbackStateComponent` accepts `kind` (`loading|empty|error`), `message`, and optional retry event.
- `FormSectionComponent` projects a heading, description, and form content.
- `ResponsiveTableComponent` projects table content and provides only layout styling.
- `ConfirmDialogComponent` accepts title/message/confirm label and emits confirm/cancel; it does not call services.

- [ ] **Step 1: Write failing component tests** for input rendering, status variants, keyboard focus, `aria-label`, feedback roles, confirmation events, and mobile table overflow.
- [ ] **Step 2: Run focused tests** with `CHROME_BIN=/tmp/opencode/chrome-headless-nosandbox npm test -- --watch=false --browsers=ChromeHeadless`; expected failure because components do not exist.
- [ ] **Step 3: Add tokens and minimal standalone components** without importing services.
- [ ] **Step 4: Run focused tests and `npm run build`**; expected component tests compile/pass or report only the environment’s missing Chrome binary.
- [ ] **Step 5: Commit** `git commit -m "feat: add shared FACE visual primitives"`.

### Task 2: Redesign public shell, login and consultation

**Files:**
- Modify: `frontend/src/app/app.html`
- Modify: `frontend/src/app/app.scss`
- Modify: `frontend/src/app/login/login.component.ts`
- Modify: `frontend/src/app/login/admin-login.component.ts`
- Modify: `frontend/src/app/consulta/consulta.component.ts`
- Test: corresponding `*.spec.ts`

**Interfaces:**
- Existing router links, logout behavior, login submissions, consultation requests, and error handling remain unchanged.

- [ ] **Step 1: Add failing tests** asserting logo/header landmarks, accessible public navigation, page header usage, focus-visible controls, and unchanged submit/request behavior.
- [ ] **Step 2: Run affected tests and verify failure.**
- [ ] **Step 3: Apply institutional shell**: logo/header/footer, gray page background, white content cards, blue primary actions, red accent, responsive mobile stacking.
- [ ] **Step 4: Migrate login and consultation to shared headers/feedback/action styles** without changing templates’ form control names or service calls.
- [ ] **Step 5: Run affected tests and production build.**
- [ ] **Step 6: Commit** `git commit -m "feat: refresh public FACE shell"`.

### Task 3: Add student progress stepper and redesign portal screens

**Files:**
- Create: `frontend/src/app/shared/progress-stepper.component.ts`
- Create: `frontend/src/app/shared/progress-stepper.component.spec.ts`
- Modify: `frontend/src/app/portal/datos-personales/datos-personales.component.ts`
- Modify: `frontend/src/app/portal/documentos/documentos.component.ts`
- Modify: `frontend/src/app/portal/seguimiento/seguimiento.component.ts`
- Test: `datos-personales.component.spec.ts`, `documentos.component.spec.ts`, `seguimiento.component.spec.ts`

**Interfaces:**
- `ProgressStepperComponent` accepts ordered `{label, state, route?, enabled?}` items and emits navigation only for enabled steps.
- Existing `SolicitudService` methods and payloads remain byte-for-byte compatible.

- [ ] **Step 1: Write failing tests** for three-step rendering, current/completed state, keyboard activation, draft-only back navigation, selected block display, document upload behavior, and confirmed-request lock.
- [ ] **Step 2: Run affected tests and verify failure.**
- [ ] **Step 3: Implement the stepper and integrate it into the three portal templates.**
- [ ] **Step 4: Refactor portal layouts into `FormSection`, two-column desktop grids, one-column mobile layouts, consistent primary/secondary actions and shared feedback states.
- [ ] **Step 5: Verify the existing “Volver a datos personales” draft behavior remains intact and no document/confirmation HTTP calls change.
- [ ] **Step 6: Run portal tests and build.**
- [ ] **Step 7: Commit** `git commit -m "feat: refresh student preinscription experience"`.

### Task 4: Redesign administration layout and navigation

**Files:**
- Modify: `frontend/src/app/admin/layout/admin-layout.component.ts`
- Test: `frontend/src/app/admin/layout/admin-layout.component.spec.ts`

**Interfaces:**
- Existing route paths, role visibility, `RouterLinkActive`, logout, and `roleGuard` behavior remain unchanged.

- [ ] **Step 1: Add failing tests** for grouped labels, role filtering, active route state, icon accessible names, mobile `aria-expanded`/`aria-controls`, auto-close, and keyboard focus.
- [ ] **Step 2: Run the layout tests and verify failure.**
- [ ] **Step 3: Add grouped sidebar presentation with simple inline/decorative icons, active state, skip link, mobile disclosure and responsive content shell.
- [ ] **Step 4: Preserve all existing route strings and role checks.
- [ ] **Step 5: Run layout tests and build.**
- [ ] **Step 6: Commit** `git commit -m "feat: refresh FACE administration navigation"`.

### Task 5: Migrate administration, audit and academic screens

**Files:**
- Modify: `frontend/src/app/admin/dashboard/dashboard.component.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.ts`
- Modify: `frontend/src/app/admin/convocatorias/convocatorias.component.ts`
- Modify: `frontend/src/app/admin/convocatorias/bloque-editor.component.ts`
- Modify: `frontend/src/app/admin/users/admin-users.component.ts`
- Modify: `frontend/src/app/admin/plantillas/plantillas.component.ts`
- Modify: `frontend/src/app/admin/plantillas/editor-correo.component.ts`
- Modify: `frontend/src/app/auditoria/pendientes/pendientes.component.ts`
- Modify: `frontend/src/app/auditoria/historial/historial.component.ts`
- Modify: `frontend/src/app/auditoria/detalle/detalle.component.ts`
- Modify: `frontend/src/app/auditoria/exportaciones/exportaciones.component.ts`
- Test: each affected component spec

**Interfaces:**
- Existing admin services, API calls, filters, pagination, forms, role guards, and action handlers remain unchanged.

- [ ] **Step 1: Add failing presentation tests** for page headers, status badges, loading/empty/error states, responsive table wrappers, filters, destructive confirmation triggers, and preserved action calls.
- [ ] **Step 2: Run the affected specs and verify failure.**
- [ ] **Step 3: Migrate each screen to shared components**: page headers, panels, tables, badges, form sections and feedback states.
- [ ] **Step 4: Keep academic quota values and formulas unchanged; visually distinguish initial, added, effective, occupied and available values.
- [ ] **Step 5: Keep narrow admin tables readable with controlled mobile overflow and stacked action areas.
- [ ] **Step 6: Run all affected specs and build.
- [ ] **Step 7: Commit** `git commit -m "feat: unify administration and audit visuals"`.

### Task 6: Accessibility, responsive regression and final verification

**Files:**
- Modify: `frontend/src/styles.scss` and any affected component styles
- Modify: affected component specs
- Test: complete frontend suite and backend suite

- [ ] **Step 1: Add regression tests** for keyboard focus, visible focus ring, mobile menu closure, form error roles, status text, 44px controls, and no changed HTTP payloads.
- [ ] **Step 2: Run full frontend tests** and record whether ChromeHeadless is available.
- [ ] **Step 3: Run `npm run build`.
- [ ] **Step 4: Run full backend suite `backend/.venv/bin/pytest -q` to verify no contract regression.
- [ ] **Step 5: Manually inspect desktop, tablet and mobile layouts for public, student and admin routes.
- [ ] **Step 6: Manually inspect keyboard navigation, contrast, focus, screen-reader labels, loading, empty and error states.
- [ ] **Step 7: Run `git diff --check` and commit** `git commit -m "test: verify FACE visual redesign"`.

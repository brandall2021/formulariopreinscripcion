# Icon-Only Actions for the Student Registry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every visible button label in the Alumnos page, its details and its form with an accessible icon-only control.

**Architecture:** Add one reusable standalone icon-button component with a fixed icon vocabulary and shared accessibility/styling rules. Use it for the Alumnos page and its child form; retain every existing handler, permission check, request, form type and destructive confirmation.

**Tech Stack:** Angular 20, TypeScript, standalone components, Jasmine/Karma, inline SVG, existing global FACE CSS tokens.

**Spec:** `docs/superpowers/specs/2026-12-11-alumnos-icon-only-actions-design.md`

## Global Constraints

- All buttons in the Alumnos page, the nested detail view, the purge dialog and `AlumnoFormComponent` render as icon-only; labels remain available through `aria-label` and `title`.
- Keep native HTML button semantics for keyboard and assistive technology.
- Every icon target is at least `44 × 44 px`; keep the global visible focus ring.
- Use inline SVG and the existing Inter, navy, red and gold tokens; add no dependency or global theme changes.
- Preserve every existing action, request, permission, role check, disabled state and confirmation flow.
- Do not convert links, inputs, selects or buttons outside this Alumnos screen and its form.

## Review Focus

- A submit control accidentally uses the default `type="button"` and stops saving the form; Task 1 pins button type behavior and Task 2 tests form submission.
- A disabled/in-flight icon loses its accessible name or becomes clickable; Task 1 covers disabled semantics and Task 2 covers busy row actions.
- An icon with the wrong handler could submit, reactivate, resend or purge the wrong record; Task 2 retains the existing action tests by accessible label.
- Mobile actions could become too small or clip; Task 2 retains flex wrapping and verifies the `44 px` target style.
- Destructive confirm/cancel icons could be indistinguishable; Task 2 checks accessible labels and preserves the written warning and typed-DNI field.

---

### Task 1: Reusable accessible icon-action control

**Files:**
- Create: `frontend/src/app/shared/icon-action-button.component.ts`
- Create: `frontend/src/app/shared/icon-action-button.component.spec.ts`

**Interfaces:**
- Produces `IconName`, a union of the icons needed by this feature: `person-add`, `search`, `chevron-left`, `chevron-right`, `eye`, `eye-off`, `edit`, `person-minus`, `person-check`, `trash`, `mail-forward`, `file-down`, `save`, `close`, and `retry`.
- Produces standalone `IconActionButtonComponent` with required `icon: IconName` and `label: string`; optional `type: "button" | "submit"`, `variant: "normal" | "primary" | "danger"`, `disabled: boolean`, and `busy: boolean`.
- Renders a native button with `aria-label` and `title` equal to the provided label; its inline SVG is hidden from assistive technology. Native click and form-submit behavior bubble normally.

- [ ] **Step 1: Write failing component tests**

Add tests that:
- every supported icon renders an SVG with `aria-hidden="true"`;
- the visible button has the supplied accessible name and tooltip but no visible text;
- `type="submit"` remains submit, default type is `button`, and disabled blocks clicks;
- the control uses a minimum `44 × 44 px` target and keeps a visible focus indicator.

- [ ] **Step 2: Run tests and verify RED**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/shared/icon-action-button.component.spec.ts`

Expected: FAIL because the shared icon component does not exist yet.

- [ ] **Step 3: Implement the shared inline-SVG icon button**

Implement the declared inputs in `icon-action-button.component.ts`. Use a compact switch over `IconName`, `currentColor` strokes, transparent icon-control styling, gold focus outline, and a distinct red `danger` variant. Mark the inner native button `unstyled` so the global `button:not(.unstyled)` rule does not restore a filled button background. Do not add an icon package.

- [ ] **Step 4: Run component tests and verify GREEN**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/shared/icon-action-button.component.spec.ts`

Expected: PASS with every icon accessible and the submit/disabled behaviors preserved.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/shared/icon-action-button.component.ts frontend/src/app/shared/icon-action-button.component.spec.ts
git commit -m "feat: add accessible icon action control"
```

### Task 2: Convert all Alumnos screen controls to icons

**Files:**
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.ts`
- Modify: `frontend/src/app/admin/alumnos/alumnos.component.spec.ts`
- Modify: `frontend/src/app/admin/alumnos/alumno-form.component.ts`
- Modify: `frontend/src/app/admin/alumnos/alumno-form.component.spec.ts`

**Interfaces:**
- Consumes Task 1 `IconActionButtonComponent`, `IconName`, and its `icon`, `label`, `type`, `variant`, `disabled`, and `busy` inputs.
- Produces icon-only actions for: new student, search, previous/next page, expand/collapse detail, edit, activate/deactivate, permanent purge, resend notification, download certificate, form save/cancel, purge cancel/confirm, retry and close/recheck states.
- Keeps filter/search labels, table headers, statuses, purge warning, DNI input, error/status copy, and modal text visible.

- [ ] **Step 1: Write failing Alumnos-page and form tests**

Update/add tests that assert:
- every rendered button in the Alumnos page/form has no visible text and has a meaningful `aria-label`, `title`, and hidden SVG;
- primary/search/pagination actions and row/detail/form actions use the intended icon and keep their existing HTTP requests and outputs;
- role visibility is unchanged (`admin` / `superadmin` mutations, superadmin-only purge, auditor read-only);
- disabled/busy state controls remain disabled and named;
- purge confirm/retry/cancel/close icons retain exact accessible names and DNI confirmation behavior;
- action controls remain at least `44 px` and wrap on narrow screens.

- [ ] **Step 2: Run focused tests and verify RED**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/alumnos.component.spec.ts --include src/app/admin/alumnos/alumno-form.component.spec.ts --include src/app/admin/alumnos/admin-alumnos.service.spec.ts`

Expected: FAIL because the page and form still render text-label buttons and have not imported the icon control.

- [ ] **Step 3: Replace every Alumnos-page button with the shared icon control**

Use the existing handlers and conditions unchanged. Give every icon a specific Spanish accessible name/title; use `type="submit"` only for form save, and use the danger variant for purge. Update affected tests to find controls by accessible name instead of visible button text.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless --include src/app/admin/alumnos/alumnos.component.spec.ts --include src/app/admin/alumnos/alumno-form.component.spec.ts --include src/app/admin/alumnos/admin-alumnos.service.spec.ts`

Expected: PASS; all prior actions remain functional and the Alumnos controls are visually icon-only.

- [ ] **Step 5: Run full frontend tests and production build**

Run: `cd frontend; npm test -- --watch=false --browsers=ChromeHeadless`

Expected: all frontend tests PASS.

Run: `cd frontend; npm run build`

Expected: build succeeds without Angular errors or budget warnings exceeding configured limits.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/app/shared/icon-action-button.component.ts frontend/src/app/shared/icon-action-button.component.spec.ts frontend/src/app/admin/alumnos
git commit -m "feat: replace student registry buttons with icons"
```

# Preview uploaded files in the student registry

## Intent

Let authorized staff view the files attached to each application directly from
**Administración → Alumnos**, without navigating to the separate audit screen.

## Approaches

1. **Inline preview of current files — selected.** Add a per-application
   “Ver archivos” action in the expanded student details. Load that
   application's current documents on demand and let staff open a PDF/image
   preview. This gives direct access while keeping the student detail compact.
2. **Download-only links.** Simpler, but requires opening files externally and
   does not meet the preference to view them in Alumnos.
3. **Include historical versions.** Useful for audit history, but expands scope;
   this request is for the currently uploaded files.

## Design

- Show one “Ver archivos” action for each application in an expanded student
  detail. Fetch document metadata only when requested.
- List the current, non-replaced documents with type, order, version, and
  status; show a “Ver archivo” action for each available file.
- Reuse the existing auditoría document-list and file-download endpoints.
- Preview PDFs in an inline frame and JPEG/PNG images inline, following the
  existing auditoría detail behavior. Provide close/loading/error/empty states
  and release object URLs when closing or destroying the view.
- Do not display object-storage keys or change role permissions.

## Constraints and non-goals

- No new backend endpoint or dependency.
- Do not show replaced/historical versions or alter uploads.
- Keep the existing Alumnos actions, filters, and roles unchanged.

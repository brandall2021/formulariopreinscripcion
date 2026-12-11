# Legajo ZIP in a single folder

## Intent

Make exported student records easier to identify and use by naming each ZIP
with the student's DNI and name, and placing every PDF in one folder.

## Approaches

1. **One named folder with flat contents — selected.** Download
   `solicitud-{dni}-{nombres}-{apellido}.zip`; when extracted, it contains one
   folder of the same name with all PDFs and `legajo.json` together. Use
   deterministic collision-safe PDF names.
2. **Rename the ZIP only.** Keep the existing per-request/per-document
   directories. This preserves current organization but does not meet the
   request to gather PDFs into one folder.

## Design

- Keep ZIP as the single browser download; browsers do not download a server
  directory as one artifact.
- Normalize DNI to digits and name parts to filesystem-safe hyphenated text for
  the ZIP and its root folder.
- Put all available PDFs and `legajo.json` directly in that one folder.
- Keep the manifest's file paths aligned with the ZIP entries and retain missing
  file records.
- Avoid overwriting same-type/version files by adding a deterministic document
  identifier suffix only when a generated filename collides.

## Constraints and non-goals

- Do not change access rules, data included in the export, object storage reads,
  missing-file handling, or API route.
- Do not create multiple browser downloads or add dependencies.

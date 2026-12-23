# Task 6 report — operational notifications

## Implemented

- Added operational notification templates for creation, received documentation,
  observations, correction readiness, approval, rejection, block transfer and
  no-capacity events.
- Added transfer context fields for previous/new block, subjects, schedules,
  date and reason; values continue through the existing HTML sanitization path.
- Added operational event aliases while preserving existing configured template
  names and idempotency behavior.
- Administrative block transfers now publish the transfer notification only
  after the primary transaction commits. Publication/enqueue failures are
  swallowed so the transfer remains committed and pending notifications remain
  retryable by the existing worker.
- Added focused tests for event coverage, transfer content/safety and primary
  transaction preservation.

## Verification

- Focused notification and admin-operation tests: **26 passed**.
- `git diff --check`: passed.
- Full backend suite: **199 passed, 97 errors** during fixture setup because
  `bloques_cupos_incrementos.actor_usuario_id` references `usuarios` before
  that model is registered (`NoReferencedTableError`). This is test metadata
  setup outside the notification changes.

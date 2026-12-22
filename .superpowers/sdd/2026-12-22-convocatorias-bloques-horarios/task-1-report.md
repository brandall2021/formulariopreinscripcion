# Task 1 report

## Changed files

- `backend/app/catalogos/academic_models.py`
- `backend/app/catalogos/__init__.py`
- `backend/app/solicitudes/models.py`
- `backend/app/infra/migrations/versions/0010_convocatorias_bloques_cupos.py`
- `backend/tests/test_migraciones.py`

## Commits

- `6a0637859a5b6bc49650893b756770e2115bb632` — `feat: add academic block and quota models`

## Tests

- `.venv/bin/pytest tests/test_migraciones.py -q -k bloques_horarios` — `1 passed, 3 deselected, 2 warnings in 4.68s`
- `.venv/bin/pytest tests/test_migraciones.py -q` — `4 passed, 2 warnings in 23.74s`

## Concerns

- Existing pytest deprecation warnings remain for the unset async fixture loop scope and FastAPI `on_event`.

## Review fix round 1

- Added a positive database check constraint for quota increments and expanded migration tests for positive-only quantities, cumulative quota records, downgrade/reversibility, history preservation, and occupancy indexes.

### Fix-round details

#### Changed files

- `backend/app/catalogos/academic_models.py`
- `backend/app/infra/migrations/versions/0010_convocatorias_bloques_cupos.py`
- `backend/tests/test_migraciones.py`
- This report file

#### Verification

- `.venv/bin/pytest tests/test_migraciones.py -q -k 'bloques_horarios or preserva_relaciones'` — `2 passed, 3 deselected, 2 warnings in 12.10s`
- `.venv/bin/pytest tests/test_migraciones.py -q -k bloques_horarios` — `1 passed, 4 deselected, 2 warnings in 6.47s`
- `.venv/bin/pytest tests/test_migraciones.py -q` — `5 passed, 2 warnings in 23.02s`

#### Concerns

- Existing pytest async fixture loop-scope and FastAPI `on_event` deprecation warnings remain.

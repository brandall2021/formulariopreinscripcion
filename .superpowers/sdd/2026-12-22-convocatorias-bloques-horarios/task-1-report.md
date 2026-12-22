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

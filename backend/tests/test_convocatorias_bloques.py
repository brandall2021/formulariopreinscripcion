from datetime import date, time, timedelta
from concurrent.futures import ThreadPoolExecutor

import pytest
from pydantic import ValidationError
from fastapi import HTTPException
from sqlalchemy.orm import sessionmaker

from app.auth.models import Usuario
from app.alumnos.models import Alumno
from app.catalogos.academic_models import (
    Bloque,
    BloqueCupoIncremento,
    BloqueMateriaHorario,
    Materia,
)
from app.catalogos.academic_service import (
    activate_convocatoria,
    add_quota,
    available_capacity,
    effective_capacity,
    get_active_convocatoria,
    list_available_blocks,
)
from app.catalogos.academic_schemas import BloqueCreate, HorarioCreate
from app.catalogos.models import Carrera, Convocatoria
from app.catalogos.admin_router import (
    ConvocatoriaCreate, ConvocatoriaUpdate, BloqueUpdate, update_bloque,
)
from app.catalogos.router import convocatoria_activa, bloques
from app.solicitudes.models import Solicitud


def convocatoria(db, *, activa=False):
    item = Convocatoria(nombre="Convocatoria", anio=2026, activa=activa)
    db.add(item)
    db.flush()
    return item


def carrera(db):
    item = Carrera(nombre="Sistemas", codigo="SIS")
    db.add(item)
    db.flush()
    return item


def bloque(db, conv, car, *, activo=True, cupo=2):
    item = Bloque(
        convocatoria_id=conv.id,
        carrera_id=car.id,
        nombre="Bloque A",
        cupo_inicial=cupo,
        activo=activo,
    )
    db.add(item)
    db.flush()
    return item


def test_no_active_convocatoria_returns_none(db):
    assert get_active_convocatoria(db) is None


def test_active_convocatoria_requires_valid_open_date_window(db):
    today = date.today()
    convocatoria(db, activa=True).fecha_apertura = (today + timedelta(days=1)).isoformat()
    db.commit()
    assert get_active_convocatoria(db) is None

    item = db.query(Convocatoria).one()
    item.fecha_apertura = "not-a-date"
    db.commit()
    assert get_active_convocatoria(db) is None


def test_convocatoria_date_schema_requires_opening_before_closing():
    with pytest.raises(ValidationError):
        ConvocatoriaCreate(
            nombre="X", anio=2026,
            fecha_apertura="2026-02-01", fecha_cierre="2026-01-31",
        )
    assert ConvocatoriaUpdate(
        fecha_apertura="2026-01-01", fecha_cierre="2026-01-31"
    ).fecha_apertura == date(2026, 1, 1)


def test_activation_deactivates_previous_and_leaves_one_active(db):
    previous = convocatoria(db, activa=True)
    target = convocatoria(db)
    db.commit()

    result = activate_convocatoria(db, target.id)

    assert result.id == target.id
    assert db.query(Convocatoria).filter_by(activa=True).count() == 1
    assert db.get(Convocatoria, previous.id).activa is False


def test_concurrent_activation_without_existing_active_leaves_one_active(db, test_engine):
    first = convocatoria(db)
    second = convocatoria(db)
    db.commit()
    ids = (first.id, second.id)
    sessions = sessionmaker(bind=test_engine, expire_on_commit=False)

    def activate(item_id):
        with sessions() as session:
            return activate_convocatoria(session, item_id).id

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(activate, ids))

    assert sorted(results) == sorted(ids)
    assert db.query(Convocatoria).filter_by(activa=True).count() == 1


def test_quota_must_be_positive(db):
    conv = convocatoria(db)
    car = carrera(db)
    block = bloque(db, conv, car)
    db.commit()

    with pytest.raises(ValueError, match="positiva"):
        add_quota(db, block.id, 0, date.today(), 1, "zero")


def test_repeated_idempotency_key_returns_original_without_duplicate_capacity(db):
    conv = convocatoria(db)
    car = carrera(db)
    block = bloque(db, conv, car)
    user = Usuario(email="admin@example.com", rol="admin")
    db.add(user)
    db.commit()

    first = add_quota(db, block.id, 3, date.today(), user.id, "same")
    second = add_quota(db, block.id, 3, date.today(), user.id, "same")

    assert second.id == first.id
    assert effective_capacity(db, block.id) == 5
    assert db.query(BloqueCupoIncremento).count() == 1


def test_concurrent_same_key_quota_returns_one_original_row(db, test_engine):
    conv = convocatoria(db)
    car = carrera(db)
    block = bloque(db, conv, car)
    user = Usuario(email="concurrent@example.com", rol="admin")
    db.add(user)
    db.commit()
    sessions = sessionmaker(bind=test_engine, expire_on_commit=False)

    def add():
        with sessions() as session:
            return add_quota(session, block.id, 3, date.today(), user.id, "race")

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: add(), range(2)))

    assert results[0].id == results[1].id
    assert db.query(BloqueCupoIncremento).count() == 1


def test_capacity_includes_additions_and_excludes_drafts(db):
    conv = convocatoria(db)
    car = carrera(db)
    block = bloque(db, conv, car, cupo=2)
    user = Usuario(email="capacity@example.com", rol="admin")
    alumno = Alumno(
        apellido="A", nombres="B", dni="100", email="capacity@example.com"
    )
    db.add_all([user, alumno])
    db.flush()
    db.add_all(
        [
            BloqueCupoIncremento(
                bloque_id=block.id,
                cantidad=3,
                fecha=date.today(),
                actor_usuario_id=user.id,
                idempotency_key="extra",
            ),
            Solicitud(
                alumno_id=alumno.id,
                convocatoria_id=conv.id,
                carrera_id=car.id,
                bloque_id=block.id,
                tipo_ingresante="comun",
                dni="1",
                estado="BORRADOR",
            ),
            Solicitud(
                alumno_id=alumno.id,
                convocatoria_id=conv.id,
                carrera_id=car.id,
                bloque_id=block.id,
                tipo_ingresante="comun",
                dni="2",
                estado="RECIBIDA",
            ),
            Solicitud(
                alumno_id=alumno.id,
                convocatoria_id=conv.id,
                carrera_id=car.id,
                bloque_id=block.id,
                tipo_ingresante="comun",
                dni="3",
                estado="ESTADO_DESCONOCIDO",
            ),
        ]
    )
    db.commit()

    assert effective_capacity(db, block.id) == 5
    assert available_capacity(db, block.id) == 4


def test_block_capacity_cannot_drop_below_occupied_requests(db):
    conv = convocatoria(db)
    car = carrera(db)
    block = bloque(db, conv, car, cupo=2)
    alumno = Alumno(apellido="A", nombres="B", dni="200", email="occupied@example.com")
    db.add(alumno)
    db.flush()
    db.add(Solicitud(
        alumno_id=alumno.id, convocatoria_id=conv.id, carrera_id=car.id,
        bloque_id=block.id, tipo_ingresante="comun", dni="200", estado="RECIBIDA",
    ))
    db.commit()
    with pytest.raises(HTTPException) as error:
        update_bloque(block.id, BloqueUpdate(cupo_inicial=0), db)
    assert error.value.status_code == 409


def test_inactive_career_is_not_eligible_for_blocks(db):
    conv = convocatoria(db)
    car = carrera(db)
    car.activa = False
    db.commit()
    from app.catalogos.admin_router import create_bloque
    from app.catalogos.academic_schemas import BloqueCreate
    with pytest.raises(HTTPException) as error:
        create_bloque(BloqueCreate(
            convocatoria_id=conv.id, carrera_id=car.id,
            nombre="A", cupo_inicial=1,
        ), db)
    assert error.value.status_code == 422


def test_available_blocks_filter_active_convocation_block_and_career(db):
    active = convocatoria(db, activa=True)
    inactive = convocatoria(db)
    wanted = carrera(db)
    other = Carrera(nombre="Derecho", codigo="DER")
    db.add(other)
    db.flush()
    expected = bloque(db, active, wanted)
    bloque(db, active, other)
    bloque(db, inactive, wanted)
    bloque(db, active, wanted, activo=False)
    db.commit()

    result = list_available_blocks(db, active.id, wanted.id)

    assert [item.id for item in result] == [expected.id]


def test_invalid_schedule_times_and_duplicate_subjects_reject(db):
    with pytest.raises(ValidationError):
        HorarioCreate(
            materia_id=1,
            dia_semana=1,
            hora_inicio="10:00",
            hora_fin="09:00",
        )

    with pytest.raises(ValidationError):
        HorarioCreate(
            materia_id=1,
            dia_semana=1,
            hora_inicio="09:00:01",
            hora_fin="10:00",
        )

    with pytest.raises(ValidationError):
        HorarioCreate(
            materia_id=1,
            dia_semana=1,
            hora_inicio=time(9, microsecond=1),
            hora_fin=time(10),
        )

    with pytest.raises(ValidationError):
        HorarioCreate(
            materia_id=1,
            dia_semana=1,
            hora_inicio="9:00",
            hora_fin="10:00",
        )

    with pytest.raises(ValidationError, match="duplicada"):
        BloqueCreate(
            convocatoria_id=1,
            carrera_id=1,
            nombre="A",
            cupo_inicial=1,
            horarios=[
                HorarioCreate(
                    materia_id=1,
                    dia_semana=1,
                    hora_inicio=time(9),
                    hora_fin=time(10),
                ),
                HorarioCreate(
                    materia_id=1,
                    dia_semana=2,
                    hora_inicio=time(11),
                    hora_fin=time(12),
                ),
            ],
        )

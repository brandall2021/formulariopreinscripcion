from datetime import datetime
from concurrent.futures import ThreadPoolExecutor
from sqlalchemy.orm import Session, sessionmaker

import pytest

import app.main  # noqa: F401
from app.alumnos.models import Alumno
from app.admin_ops.models import AuditoriaOperacion, TransferenciaBloque
from app.admin_ops.service import registrar_auditoria, transferir_bloque
from app.auth.models import Usuario
from app.catalogos.academic_models import Bloque
from app.catalogos.models import Carrera, Convocatoria
from app.solicitudes.models import Solicitud


def _fixture(db, *, estado="BORRADOR", capacity=2):
    convocatoria = Convocatoria(nombre="Convocatoria", anio=2026, activa=True)
    carrera = Carrera(nombre="Carrera", codigo=f"ADM-{db.query(Carrera).count() + 1}", activa=True)
    db.add_all([
        convocatoria, carrera,
        Alumno(
            apellido="A", nombres="B", dni=str(db.query(Alumno).count() + 1),
            email=f"{estado}-{capacity}-{db.query(Alumno).count()}@test",
        ),
        Usuario(
            email=f"actor-{estado}-{capacity}-{db.query(Usuario).count()}@test",
            rol="ADMIN", activo=True,
        ),
    ])
    db.flush()
    origen = Bloque(
        convocatoria_id=convocatoria.id, carrera_id=carrera.id,
        nombre="Origen", cupo_inicial=10, activo=True,
    )
    destino = Bloque(
        convocatoria_id=convocatoria.id, carrera_id=carrera.id,
        nombre="Destino", cupo_inicial=capacity, activo=True,
    )
    db.add_all([origen, destino])
    db.flush()
    db.flush()
    alumno = db.query(Alumno).order_by(Alumno.id.desc()).first()
    solicitud = Solicitud(
        alumno_id=alumno.id, convocatoria_id=convocatoria.id, carrera_id=carrera.id,
        bloque_id=origen.id, tipo_ingresante="nuevo", dni="1",
        estado=estado,
    )
    db.add(solicitud)
    db.commit()
    return solicitud, origen, destino, db.query(Usuario).order_by(Usuario.id.desc()).first()


def test_transferir_bloque_actualiza_y_audita_borrador(db):
    solicitud, origen, destino, actor = _fixture(db)

    result = transferir_bloque(db, solicitud.id, destino.id, "Reorganización", actor.id)

    assert result.bloque_id == destino.id
    transferencia = db.query(TransferenciaBloque).one()
    assert (transferencia.solicitud_id, transferencia.bloque_anterior_id,
            transferencia.bloque_nuevo_id, transferencia.motivo,
            transferencia.actor_usuario_id) == (
                solicitud.id, origen.id, destino.id, "Reorganización", actor.id
            )
    assert isinstance(transferencia.created_at, datetime)
    audit = db.query(AuditoriaOperacion).one()
    assert (audit.entidad, audit.accion, audit.actor_usuario_id,
            audit.valor_anterior, audit.valor_nuevo) == (
            "solicitud", "TRANSFERENCIA_BLOQUE", actor.id,
                str(origen.id), str(destino.id)
            )


def test_registrar_auditoria_conserva_actor_motivo_y_valores(db):
    solicitud, _, _, actor = _fixture(db)

    registrar_auditoria(
        db, "solicitud", solicitud.id, "ACTUALIZAR_ESTUDIANTE",
        actor.id, "Corrección administrativa", "antes", "después",
    )
    db.commit()

    audit = db.query(AuditoriaOperacion).one()
    assert (audit.actor_usuario_id, audit.motivo, audit.valor_anterior,
            audit.valor_nuevo) == (
                actor.id, "Corrección administrativa", "antes", "después"
            )


def test_transferir_bloque_permite_estado_confirmado_y_libera_origen(db):
    solicitud, origen, destino, actor = _fixture(db, estado="RECIBIDA")
    other_alumno = Alumno(
        apellido="C", nombres="D", dni="other", email="other@test",
    )
    db.add(other_alumno)
    db.flush()
    other = Solicitud(
        alumno_id=other_alumno.id, convocatoria_id=solicitud.convocatoria_id,
        carrera_id=solicitud.carrera_id, bloque_id=destino.id,
        tipo_ingresante="nuevo", dni="other", estado="RECIBIDA",
    )
    db.add(other)
    db.commit()

    transferir_bloque(db, solicitud.id, destino.id, "Cambio", actor.id)

    assert db.query(Solicitud).filter_by(bloque_id=origen.id).count() == 0
    assert db.query(Solicitud).filter_by(bloque_id=destino.id).count() == 2


def test_transferir_bloque_rechaza_estado_rechazado(db):
    solicitud, _, destino, actor = _fixture(db, estado="RECHAZADA")
    with pytest.raises(ValueError, match="rechazada"):
        transferir_bloque(db, solicitud.id, destino.id, "Cambio", actor.id)


def test_transferir_bloque_rechaza_validaciones(db):
    solicitud, origen, destino, actor = _fixture(db)
    with pytest.raises(ValueError, match="motivo"):
        transferir_bloque(db, solicitud.id, destino.id, " ", actor.id)
    with pytest.raises(ValueError, match="diferente"):
        transferir_bloque(db, solicitud.id, origen.id, "Cambio", actor.id)

    destino.activo = False
    db.commit()
    with pytest.raises(ValueError, match="activo"):
        transferir_bloque(db, solicitud.id, destino.id, "Cambio", actor.id)


def test_transferir_bloque_rechaza_cupo_lleno(db):
    solicitud, _, destino, actor = _fixture(db, capacity=0)
    with pytest.raises(ValueError, match="cupo"):
        transferir_bloque(db, solicitud.id, destino.id, "Cambio", actor.id)


def test_transferir_bloque_rechaza_carrera_distinta_y_no_cambia_solicitud(db):
    solicitud, origen, destino, actor = _fixture(db)
    otra_carrera = Carrera(nombre="Otra", codigo="OTRA", activa=True)
    db.add(otra_carrera)
    db.flush()
    destino.carrera_id = otra_carrera.id
    db.commit()

    with pytest.raises(ValueError, match="misma convocatoria y carrera"):
        transferir_bloque(db, solicitud.id, destino.id, "Cambio", actor.id)

    db.refresh(solicitud)
    assert solicitud.bloque_id == origen.id
    assert db.query(TransferenciaBloque).count() == 0


def test_transferir_bloque_rechaza_convocatoria_distinta_y_no_cambia_solicitud(db):
    solicitud, origen, destino, actor = _fixture(db)
    otra_convocatoria = Convocatoria(nombre="Otra", anio=2027, activa=False)
    db.add(otra_convocatoria)
    db.flush()
    destino.convocatoria_id = otra_convocatoria.id
    db.commit()

    with pytest.raises(ValueError, match="misma convocatoria y carrera"):
        transferir_bloque(db, solicitud.id, destino.id, "Cambio", actor.id)

    db.refresh(solicitud)
    assert solicitud.bloque_id == origen.id
    assert db.query(TransferenciaBloque).count() == 0


def test_transferir_bloque_concurrente_gana_a_lo_sumo_uno_el_ultimo_cupo(db):
    solicitud, origen, destino, actor = _fixture(db, estado="RECIBIDA", capacity=1)
    alumno = Alumno(apellido="C", nombres="D", dni="other", email="other@test")
    db.add(alumno)
    db.flush()
    segunda = Solicitud(
        alumno_id=alumno.id, convocatoria_id=solicitud.convocatoria_id,
        carrera_id=solicitud.carrera_id, bloque_id=origen.id,
        tipo_ingresante="nuevo", dni="other", estado="RECIBIDA",
    )
    db.add(segunda)
    db.commit()
    SessionFactory = sessionmaker(bind=db.bind, expire_on_commit=False)

    def transfer(solicitud_id):
        with SessionFactory() as worker_db:
            try:
                transferir_bloque(worker_db, solicitud_id, destino.id, "Cambio", actor.id)
                return "ok"
            except ValueError:
                return "full"

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(transfer, (solicitud.id, segunda.id)))

    assert results.count("ok") == 1
    assert results.count("full") == 1
    db.expire_all()
    assert db.query(Solicitud).filter_by(bloque_id=destino.id).count() == 1
    assert db.query(TransferenciaBloque).count() == 1

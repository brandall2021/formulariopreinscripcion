from datetime import datetime, timedelta

import pytest
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.auditorias.models import Auditoria, Observacion
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.documentos.models import Documento
from app.infra.config import get_settings
from app.notificaciones.models import Notificacion
from app.notificaciones.recordatorios import enviar_recordatorios
from app.solicitudes.models import Solicitud


@pytest.fixture
def escenario(db: Session):
    conv = Convocatoria(nombre="2026", anio=2026, activa=True)
    carrera = Carrera(nombre="Contador Público", codigo="CP", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                    email="ana@example.com", celular="+5493815555555")
    tipo = TipoDocumento(codigo="dni", nombre="DNI frente y dorso")
    auditor = Usuario(email="auditora@face.unt.edu.ar", rol="auditor")
    db.add_all([conv, carrera, alumno, tipo, auditor])
    db.flush()
    sol = Solicitud(numero="FACE-2026-92001", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=carrera.id,
                    tipo_ingresante="nuevo", dni=alumno.dni,
                    estado="PENDIENTE_ALUMNO")
    db.add(sol)
    db.flush()
    doc = Documento(solicitud_id=sol.id, tipo_documento_id=tipo.id, estado="OBSERVADO")
    db.add(doc)
    db.flush()
    audit = Auditoria(solicitud_id=sol.id, auditor_id=auditor.id, resultado="OBSERVADA")
    db.add(audit)
    db.flush()
    db.add(Observacion(auditoria_id=audit.id, documento_id=doc.id,
                       motivo="La foto está borrosa"))
    db.commit()
    return sol


def _observada(db, sol, cuando):
    db.add(Notificacion(solicitud_id=sol.id, evento="OBSERVADA", canal="email",
                        destinatario="ana@example.com", estado="ENVIADA",
                        asunto="Observaciones", cuerpo="...",
                        idempotency_key=f"obs|{sol.id}", created_at=cuando))
    db.commit()


def test_envia_recordatorio_entre_48h_y_7dias(db, escenario):
    ahora = datetime(2026, 12, 4, 12, 0, 0)
    _observada(db, escenario, ahora - timedelta(days=3))
    encoladas = []
    assert enviar_recordatorios(db, ahora=ahora, on_enqueue=encoladas.append) == 1
    assert len(encoladas) == 1
    fila = db.query(Notificacion).filter_by(evento="RECORDATORIO").one()
    assert fila.destinatario == "ana@example.com"
    assert "DNI frente y dorso" in fila.cuerpo
    assert f"{get_settings().app_base_url.rstrip('/')}/portal/seguimiento/{escenario.id}" in fila.cuerpo


def test_recordatorio_registra_la_fecha_usada_para_la_ejecucion(db, escenario):
    ahora = datetime(2026, 12, 4, 12, 0, 0)
    _observada(db, escenario, ahora - timedelta(days=3))
    assert enviar_recordatorios(db, ahora=ahora) == 1
    assert db.query(Notificacion).filter_by(evento="RECORDATORIO").one().created_at == ahora


def test_no_envia_antes_de_48_horas(db, escenario):
    ahora = datetime(2026, 12, 4, 12, 0, 0)
    _observada(db, escenario, ahora - timedelta(hours=10))
    assert enviar_recordatorios(db, ahora=ahora) == 0
    assert db.query(Notificacion).filter_by(evento="RECORDATORIO").count() == 0


def test_no_envia_despues_de_7_dias(db, escenario):
    ahora = datetime(2026, 12, 4, 12, 0, 0)
    _observada(db, escenario, ahora - timedelta(days=8))
    assert enviar_recordatorios(db, ahora=ahora) == 0


def test_maximo_dos_recordatorios(db, escenario):
    ahora = datetime(2026, 12, 4, 12, 0, 0)
    _observada(db, escenario, ahora - timedelta(days=4))
    assert enviar_recordatorios(db, ahora=ahora) == 1
    assert enviar_recordatorios(db, ahora=ahora + timedelta(days=3)) == 1
    assert enviar_recordatorios(db, ahora=ahora + timedelta(days=6)) == 0
    claves = [fila.idempotency_key for fila in
              db.query(Notificacion).filter_by(evento="RECORDATORIO").all()]
    assert len(claves) == len(set(claves)) == 2


def test_no_envia_si_no_quedan_observaciones(db, escenario):
    ahora = datetime(2026, 12, 4, 12, 0, 0)
    _observada(db, escenario, ahora - timedelta(days=3))
    for obs in db.query(Observacion).all():
        obs.resuelta_en = ahora
    db.commit()
    assert enviar_recordatorios(db, ahora=ahora) == 0

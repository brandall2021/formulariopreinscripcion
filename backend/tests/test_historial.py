from datetime import datetime
from types import SimpleNamespace

import pytest

from app.admin_ops.models import AuditoriaOperacion, TransferenciaBloque
from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.auditorias.models import Auditoria, Observacion
from app.catalogos.academic_models import Bloque
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.documentos.models import Documento, DocumentoVersion
from app.historial.models import HistorialEstado
from app.historial.service import _serializar, eventos
from app.notificaciones.models import Notificacion
from app.solicitudes.models import Solicitud
from app.solicitudes.router import router as solicitudes_router


@pytest.fixture
def historial_completo(db):
    conv = Convocatoria(nombre="2026", anio=2026, activa=True)
    carrera = Carrera(nombre="Contador Público", codigo="CP", activa=True)
    tipo = TipoDocumento(codigo="dni", nombre="DNI")
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                    email="ana@example.com")
    otro = Alumno(apellido="Gómez", nombres="Luis", dni="30123457",
                  email="luis@example.com")
    actor = Usuario(email="auditor@example.com", rol="auditor")
    db.add_all([conv, carrera, tipo, alumno, otro, actor])
    db.flush()
    solicitud = Solicitud(
        numero="FACE-2026-00001", alumno_id=alumno.id, convocatoria_id=conv.id,
        carrera_id=carrera.id, tipo_ingresante="nuevo", dni=alumno.dni,
        estado="RECIBIDA", created_at=datetime(2026, 1, 1, 9),
    )
    solicitud_otra = Solicitud(
        numero="FACE-2026-00002", alumno_id=otro.id, convocatoria_id=conv.id,
        carrera_id=carrera.id, tipo_ingresante="nuevo", dni=otro.dni,
        estado="RECIBIDA", created_at=datetime(2026, 1, 1, 9),
    )
    db.add_all([solicitud, solicitud_otra])
    db.flush()
    bloque_anterior = Bloque(
        convocatoria_id=conv.id, carrera_id=carrera.id, nombre="Mañana",
        cupo_inicial=10, activo=True,
    )
    bloque_nuevo = Bloque(
        convocatoria_id=conv.id, carrera_id=carrera.id, nombre="Tarde",
        cupo_inicial=10, activo=True,
    )
    db.add_all([bloque_anterior, bloque_nuevo])
    db.flush()
    db.add(TransferenciaBloque(
        solicitud_id=solicitud.id, bloque_anterior_id=bloque_anterior.id,
        bloque_nuevo_id=bloque_nuevo.id, motivo="Reorganización",
        actor_usuario_id=actor.id, created_at=datetime(2026, 1, 2, 9),
    ))
    documento = Documento(
        solicitud_id=solicitud.id, tipo_documento_id=tipo.id, estado="OBSERVADO",
        updated_at=datetime(2026, 1, 3, 9),
    )
    db.add(documento)
    db.flush()
    db.add_all([
        DocumentoVersion(
            documento_id=documento.id, numero=1, object_key="dni-1.pdf",
            mime="application/pdf", bytes=10, checksum="a" * 64,
            creado_por="alumno", creado_en=datetime(2026, 1, 3, 9),
        ),
        DocumentoVersion(
            documento_id=documento.id, numero=2, object_key="dni-2.pdf",
            mime="application/pdf", bytes=10, checksum="b" * 64,
            creado_por="alumno", creado_en=datetime(2026, 1, 5, 9),
        ),
    ])
    auditoria = Auditoria(
        solicitud_id=solicitud.id, auditor_id=actor.id, resultado="OBSERVADA",
        fecha=datetime(2026, 1, 4, 9), notas="nota interna no pública",
    )
    db.add(auditoria)
    db.flush()
    db.add(Observacion(
        auditoria_id=auditoria.id, documento_id=documento.id,
        motivo="Falta nitidez",
    ))
    db.add(HistorialEstado(
        solicitud_id=solicitud.id, estado_anterior="RECIBIDA",
        estado_nuevo="DOCUMENTACION_APROBADA", actor="auditor:1",
        fecha=datetime(2026, 1, 6, 9), motivo="Decisión",
    ))
    db.add(AuditoriaOperacion(
        entidad="alumno", entidad_id=alumno.id, accion="ACTUALIZAR_ALUMNO",
        actor_usuario_id=actor.id, motivo="nota interna",
        valor_anterior='{"email":"old@example.com"}',
        valor_nuevo='{"email":"ana@example.com"}',
        created_at=datetime(2026, 1, 2, 8),
    ))
    db.add(Notificacion(
        solicitud_id=solicitud.id, evento="DOCUMENTACION_APROBADA", canal="email",
        destinatario="ana@example.com", estado="ENVIADA",
        asunto="Aprobada", cuerpo="contenido interno", idempotency_key="history-1",
        created_at=datetime(2026, 1, 7, 9),
    ))
    db.commit()
    return solicitud, solicitud_otra


def test_historial_autenticado_declara_respuesta_tipada():
    ruta = next(
        ruta for ruta in solicitudes_router.routes
        if ruta.path == "/solicitudes/{solicitud_id}/historial"
    )

    assert ruta.response_model is not None


def test_cambio_de_datos_se_proyecta_como_evento_publico():
    fila = SimpleNamespace(
        id=4,
        estado_anterior="BORRADOR",
        estado_nuevo="BORRADOR",
        actor="alumno",
        fecha=datetime(2026, 1, 1, 10),
        motivo=None,
    )

    assert _serializar(fila, publico=True)["tipo"] == "CAMBIO_DATOS"


def test_historial_publico_omite_motivo_interno_de_decision():
    fila = SimpleNamespace(
        id=5,
        estado_anterior="EN_AUDITORIA",
        estado_nuevo="RECHAZADA",
        actor="auditor:1",
        fecha=datetime(2026, 1, 1, 10),
        motivo="Nota administrativa confidencial",
    )

    assert _serializar(fila, publico=True)["motivo"] is None
    assert _serializar(fila, publico=False)["motivo"] == "Nota administrativa confidencial"


def test_historial_publico_cubre_categorias_aisla_alumno_y_oculta_internos(
    db, historial_completo
):
    solicitud, otra = historial_completo

    timeline = eventos(db, solicitud.id, publico=True)
    tipos = {evento["tipo"] for evento in timeline}

    assert tipos >= {
        "CREACION_SOLICITUD", "CAMBIO_DATOS", "CAMBIO_BLOQUE",
        "DOCUMENTO_SUBIDO", "OBSERVACION", "CORRECCION", "DECISION",
        "NOTIFICACION",
    }
    assert [evento["fecha"] for evento in timeline] == sorted(
        evento["fecha"] for evento in timeline
    )
    assert all(
        "notas" not in evento and "token" not in evento and "ip" not in evento
        and "destinatario" not in evento and "valor_anterior" not in evento
        and "valor_nuevo" not in evento
        for evento in timeline
    )
    assert "luis@example.com" not in str(timeline)
    assert eventos(db, otra.id, publico=True) != timeline

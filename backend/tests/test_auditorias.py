import json
import pytest
from sqlalchemy.orm import Session
from app.alumnos.models import Alumno
from app.auditorias.models import Auditoria, Observacion
from app.auditorias.service import registrar_auditoria
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.documentos.models import Documento
from app.solicitudes.models import Solicitud

@pytest.fixture
def solicitud_en_auditoria(db: Session):
    conv = Convocatoria(nombre="2026-aud", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECOA", activa=True)
    alumno = Alumno(apellido="López", nombres="María", dni="32123456",
                    email="maria-aud@example.com", celular="+5493815555555")
    td = TipoDocumento(codigo="dni", nombre="DNI")
    auditor = Usuario(email="auditor-aud@example.com", password_hash="x",
                      rol="auditor", activo=True)
    db.add_all([conv, car, alumno, td, auditor])
    db.flush()
    sol = Solicitud(numero="FACE-2026-90002", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni, estado="EN_AUDITORIA")
    db.add(sol)
    db.flush()
    doc = Documento(solicitud_id=sol.id, tipo_documento_id=td.id, estado="EN_REVISION",
                    version=1, version_vigente_id=1)
    db.add(doc)
    db.commit()
    return sol, doc, auditor.id


def test_observacion_cambia_estado(solicitud_en_auditoria, db: Session):
    sol, doc, auditor_id = solicitud_en_auditoria
    eventos = []
    registrar_auditoria(db, sol.id, auditor_id,
                        [{"documento_id": doc.id, "version": doc.version, "resultado": "OBSERVADO",
                          "motivo": "El reverso del DNI es ilegible."}],
                        on_event=lambda evento, datos: eventos.append(evento))
    assert sol.estado == "PENDIENTE_ALUMNO"
    assert db.query(Observacion).filter_by(documento_id=doc.id).count() == 1
    assert eventos == ["OBSERVADA"]


def test_aprobacion_total(solicitud_en_auditoria, db: Session):
    sol, doc, auditor_id = solicitud_en_auditoria
    eventos = []
    registrar_auditoria(db, sol.id, auditor_id,
                        [{"documento_id": doc.id, "version": doc.version, "resultado": "APROBADO"}],
                        on_event=lambda evento, datos: eventos.append(evento))
    assert sol.estado == "DOCUMENTACION_APROBADA"
    assert db.get(Documento, doc.id).estado == "APROBADO"
    assert eventos == ["DOCUMENTACION_APROBADA"]


def test_auditoria_revisa_cada_archivo_del_mismo_requisito(solicitud_en_auditoria, db: Session):
    import jwt
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.auditorias.router import router as auditorias_router
    from app.infra.config import get_settings
    from app.infra.db import get_db

    sol, primero, auditor_id = solicitud_en_auditoria
    segundo = Documento(solicitud_id=sol.id, tipo_documento_id=primero.tipo_documento_id,
                        orden=2, estado="EN_REVISION", version=1, version_vigente_id=2)
    db.add(segundo)
    db.commit()
    app = FastAPI()
    app.include_router(auditorias_router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    token = jwt.encode(
        {"sub": db.get(Usuario, auditor_id).email, "rol": "auditor", "exp": 9999999999},
        get_settings().secret_key, algorithm="HS256")
    headers = {"Authorization": f"Bearer {token}"}

    respuesta = client.get(f"/auditorias/solicitudes/{sol.id}/documentos",
                           headers=headers)
    assert respuesta.status_code == 200
    assert [(row["documento_id"], row["tipo_nombre"], row["orden"])
            for row in respuesta.json()] == [
                (primero.id, "DNI", 1), (segundo.id, "DNI", 2)]

    with pytest.raises(ValueError, match="todos los documentos"):
        registrar_auditoria(db, sol.id, auditor_id, [
            {"documento_id": primero.id, "version": 1, "resultado": "APROBADO"},
        ])


def test_motivo_none_y_documento_inexistente_no_mutantan(solicitud_en_auditoria,
                                                         db: Session):
    sol, doc, auditor_id = solicitud_en_auditoria
    with pytest.raises(ValueError, match="motivo obligatorio"):
        registrar_auditoria(db, sol.id, auditor_id,
                            [{"documento_id": doc.id, "version": doc.version, "resultado": "OBSERVADO",
                              "motivo": None}])
    with pytest.raises(ValueError, match="no pertenece"):
        registrar_auditoria(db, sol.id, auditor_id,
                            [{"documento_id": 999999, "version": 1, "resultado": "APROBADO"}])
    assert db.query(Auditoria).count() == 0
    assert db.query(Observacion).count() == 0
    assert db.get(Documento, doc.id).estado == "EN_REVISION"


def test_rechaza_documento_duplicado(solicitud_en_auditoria, db: Session):
    sol, doc, auditor_id = solicitud_en_auditoria
    with pytest.raises(ValueError, match="duplicado"):
        registrar_auditoria(db, sol.id, auditor_id, [
            {"documento_id": doc.id, "version": doc.version, "resultado": "OBSERVADO", "motivo": "a"},
            {"documento_id": doc.id, "version": doc.version, "resultado": "APROBADO"},
        ])
    assert db.query(Observacion).count() == 0


def test_aprobacion_parcial_se_rechaza(solicitud_en_auditoria, db: Session):
    sol, doc, auditor_id = solicitud_en_auditoria
    td = TipoDocumento(codigo="recibo", nombre="Recibo de sueldo")
    db.add(td)
    db.flush()
    otro = Documento(solicitud_id=sol.id, tipo_documento_id=td.id,
                     estado="EN_REVISION", version=1, version_vigente_id=1)
    db.add(otro)
    db.commit()
    with pytest.raises(ValueError, match="todos los documentos"):
        registrar_auditoria(db, sol.id, auditor_id, [
            {"documento_id": doc.id, "version": doc.version, "resultado": "APROBADO"},
        ])
    assert db.query(Auditoria).count() == 0
    assert db.query(Observacion).count() == 0
    assert sol.estado == "EN_AUDITORIA"
    assert db.get(Documento, doc.id).estado == "EN_REVISION"
    assert db.get(Documento, otro.id).estado == "EN_REVISION"


def test_version_obsoleta_se_rechaza(solicitud_en_auditoria, db: Session):
    sol, doc, auditor_id = solicitud_en_auditoria
    with pytest.raises(ValueError, match="versión obsoleta"):
        registrar_auditoria(db, sol.id, auditor_id, [
            {"documento_id": doc.id, "version": doc.version + 1,
             "resultado": "APROBADO"},
        ])
    assert db.query(Auditoria).count() == 0
    assert db.query(Observacion).count() == 0
    assert sol.estado == "EN_AUDITORIA"
    assert db.get(Documento, doc.id).estado == "EN_REVISION"


def test_version_evaluada_queda_registrada(solicitud_en_auditoria, db: Session):
    sol, doc, auditor_id = solicitud_en_auditoria
    audit = registrar_auditoria(db, sol.id, auditor_id, [
        {"documento_id": doc.id, "version": doc.version, "resultado": "APROBADO"},
    ])
    assert {"documento_id": doc.id, "version": 1, "resultado": "APROBADO", "motivo": None} in json.loads(audit.notas)


def test_rechazo_registra_motivo_y_auditor(solicitud_en_auditoria, db: Session):
    sol, doc, auditor_id = solicitud_en_auditoria
    decision = {"documento_id": doc.id, "version": doc.version, "resultado": "RECHAZADO"}
    with pytest.raises(ValueError, match="motivo obligatorio"):
        registrar_auditoria(db, sol.id, auditor_id, [decision])

    decision["motivo"] = "El documento no corresponde a la persona solicitante."
    audit = registrar_auditoria(db, sol.id, auditor_id, [decision])
    assert sol.estado == "RECHAZADA"
    assert doc.estado == "RECHAZADO"
    assert audit.auditor_id == auditor_id
    assert audit.fecha is not None
    assert json.loads(audit.notas) == [decision]


def test_superadmin_puede_exportar_legajo(solicitud_en_auditoria, db: Session):
    import jwt
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.auditorias.router import router as auditorias_router
    from app.auth.models import Usuario
    from app.documentos.router import get_store
    from app.infra.config import get_settings
    from app.infra.db import get_db

    sol, _, _ = solicitud_en_auditoria
    settings = get_settings()
    superadmin = Usuario(
        email=settings.superadmin_email,
        password_hash=None,
        rol="superadmin",
        activo=True,
    )
    db.add(superadmin)
    db.commit()

    app = FastAPI()
    app.include_router(auditorias_router)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_store] = lambda: object()
    token = jwt.encode(
        {"sub": settings.superadmin_email, "rol": "superadmin", "exp": 9999999999},
        settings.secret_key,
        algorithm="HS256",
    )

    response = TestClient(app).get(
        f"/auditorias/solicitudes/{sol.id}/legajo",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"


def test_reauditoria_audita_solo_documentos_pendientes(solicitud_en_auditoria,
                                                       db: Session):
    sol, aprobado, auditor_id = solicitud_en_auditoria
    sol.estado = "EN_REAUDITORIA"
    aprobado.estado = "APROBADO"
    td = TipoDocumento(codigo="constancia", nombre="Constancia")
    db.add(td)
    db.flush()
    pendiente = Documento(solicitud_id=sol.id, tipo_documento_id=td.id,
                          estado="EN_REVISION", version=2, version_vigente_id=2)
    db.add(pendiente)
    db.commit()

    eventos = []
    audit = registrar_auditoria(db, sol.id, auditor_id, [
        {"documento_id": pendiente.id, "version": pendiente.version,
         "resultado": "APROBADO"},
    ], on_event=lambda evento, datos: eventos.append(evento))

    assert sol.estado == "DOCUMENTACION_APROBADA"
    assert db.get(Documento, aprobado.id).estado == "APROBADO"
    assert db.get(Documento, pendiente.id).estado == "APROBADO"
    assert eventos == ["DOCUMENTACION_APROBADA"]
    assert json.loads(audit.notas) == [
        {"documento_id": pendiente.id, "version": 2,
         "resultado": "APROBADO", "motivo": None},
    ]


def test_reauditoria_observacion_conserva_documentos_aprobados(
        solicitud_en_auditoria, db: Session):
    sol, aprobado, auditor_id = solicitud_en_auditoria
    sol.estado = "EN_REAUDITORIA"
    aprobado.estado = "APROBADO"
    td = TipoDocumento(codigo="constancia", nombre="Constancia")
    db.add(td)
    db.flush()
    pendiente = Documento(solicitud_id=sol.id, tipo_documento_id=td.id,
                          estado="EN_REVISION", version=2, version_vigente_id=2)
    db.add(pendiente)
    db.commit()

    eventos = []
    registrar_auditoria(db, sol.id, auditor_id, [
        {"documento_id": pendiente.id, "version": pendiente.version,
         "resultado": "OBSERVADO", "motivo": "Sigue ilegible"},
    ], on_event=lambda evento, datos: eventos.append(evento))

    assert sol.estado == "PENDIENTE_ALUMNO"
    assert db.get(Documento, aprobado.id).estado == "APROBADO"
    assert db.get(Documento, pendiente.id).estado == "OBSERVADO"
    assert db.query(Observacion).filter_by(documento_id=pendiente.id).count() == 1
    assert eventos == ["OBSERVADA"]


def test_reauditoria_rechaza_decision_sobre_documento_aprobado(
        solicitud_en_auditoria, db: Session):
    sol, aprobado, auditor_id = solicitud_en_auditoria
    sol.estado = "EN_REAUDITORIA"
    aprobado.estado = "APROBADO"
    td = TipoDocumento(codigo="constancia", nombre="Constancia")
    db.add(td)
    db.flush()
    pendiente = Documento(solicitud_id=sol.id, tipo_documento_id=td.id,
                          estado="EN_REVISION", version=2, version_vigente_id=2)
    db.add(pendiente)
    db.commit()

    with pytest.raises(ValueError, match="documentos pendientes"):
        registrar_auditoria(db, sol.id, auditor_id, [
            {"documento_id": aprobado.id, "version": aprobado.version,
             "resultado": "OBSERVADO", "motivo": "No corresponde"},
        ])

    assert sol.estado == "EN_REAUDITORIA"
    assert db.get(Documento, aprobado.id).estado == "APROBADO"
    assert db.get(Documento, pendiente.id).estado == "EN_REVISION"
    assert db.query(Auditoria).count() == 0
    assert db.query(Observacion).count() == 0

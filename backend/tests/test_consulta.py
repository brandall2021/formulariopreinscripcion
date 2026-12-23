import json
from datetime import datetime

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.auditorias.models import Auditoria, Observacion
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.consulta.router import router as consulta_router
from app.documentos.models import Documento
from app.historial.models import HistorialEstado
from app.infra.db import get_db
from app.solicitudes.models import Solicitud


def _app(db: Session):
    app = FastAPI()
    app.include_router(consulta_router)
    app.dependency_overrides[get_db] = lambda: db
    return app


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
    sol = Solicitud(numero="FACE-2026-91001", alumno_id=alumno.id,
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
    for anterior, nuevo, actor in (
            (None, "RECIBIDA", "alumno"),
            ("RECIBIDA", "EN_VALIDACION", "sistema"),
            ("EN_VALIDACION", "EN_AUDITORIA", "sistema"),
            ("EN_AUDITORIA", "OBSERVADA", "auditora@face.unt.edu.ar"),
            ("OBSERVADA", "PENDIENTE_ALUMNO", "auditora@face.unt.edu.ar")):
        db.add(HistorialEstado(solicitud_id=sol.id, estado_anterior=anterior,
                               estado_nuevo=nuevo, actor=actor,
                               fecha=datetime(2026, 12, 1, 12, 0, 0)))
    db.commit()
    return sol


def test_consulta_publica_devuelve_estado_e_historial(db, escenario):
    cliente = TestClient(_app(db))
    respuesta = cliente.post("/consulta", json={
        "numero": "face-2026-91001", "dni": "30.123.456"})
    assert respuesta.status_code == 200
    data = respuesta.json()
    assert data["numero"] == "FACE-2026-91001"
    assert data["estado"] == "PENDIENTE_ALUMNO"
    assert data["estado_etiqueta"] == "Corrección pendiente"
    assert data["carrera"] == "Contador Público"
    assert data["documentos_observados"] == [
        {"nombre": "DNI frente y dorso", "motivo": "La foto está borrosa"}]
    assert any(evento["estado_nuevo"] == "PENDIENTE_ALUMNO"
               for evento in data["historial"])
    assert data["historial"][0]["actor"] == "Alumno"
    assert data["historial"][-1]["actor"] == "Equipo de admisión"


def test_consulta_no_expone_datos_de_contacto(db, escenario):
    cliente = TestClient(_app(db))
    data = cliente.post("/consulta", json={
        "numero": "FACE-2026-91001", "dni": "30123456"}).json()
    crudo = json.dumps(data)
    assert "ana@example.com" not in crudo
    assert "3815555555" not in crudo


def test_consulta_rechaza_dni_que_no_coincide(db, escenario):
    cliente = TestClient(_app(db))
    respuesta = cliente.post("/consulta", json={
        "numero": "FACE-2026-91001", "dni": "99999999"})
    assert respuesta.status_code == 404
    assert "No encontramos" in respuesta.json()["detail"]


def test_consulta_rechaza_solicitud_inexistente(db, escenario):
    cliente = TestClient(_app(db))
    assert cliente.post("/consulta", json={
        "numero": "FACE-2026-00000", "dni": "30123456"}).status_code == 404


def test_consulta_valida_campos_obligatorios(db, escenario):
    cliente = TestClient(_app(db))
    assert cliente.post("/consulta", json={"numero": "", "dni": ""}).status_code == 422


def test_consulta_historial_publico_tiene_eventos_tipados_y_no_campos_internos(db, escenario):
    cliente = TestClient(_app(db))

    data = cliente.post("/consulta", json={
        "numero": "FACE-2026-91001", "dni": "30123456"}).json()

    assert {evento["tipo"] for evento in data["historial"]} >= {
        "CREACION_SOLICITUD", "DECISION",
    }
    assert data["historial"] == sorted(
        data["historial"], key=lambda evento: (evento["fecha"], evento["id"]))
    assert all(
        set(evento) <= {
            "id", "tipo", "etiqueta", "descripcion", "fecha", "motivo", "actor",
            "estado_anterior", "estado_nuevo",
        }
        for evento in data["historial"]
    )
    assert all(
        "ip" not in evento and "token" not in evento and "notas" not in evento
        for evento in data["historial"]
    )

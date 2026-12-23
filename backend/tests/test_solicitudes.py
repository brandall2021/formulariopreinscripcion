import pytest
from datetime import date, time
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
import jwt
from app.infra.config import get_settings
from app.alumnos.models import Alumno
from app.catalogos.models import Carrera, Convocatoria, RequisitoDocumental
from app.catalogos.academic_models import Bloque, BloqueMateriaHorario, Materia
from app.catalogos.seed import seed_catalogos
from app.documentos.models import Documento
from app.historial.models import HistorialEstado
from app.infra.db import get_db
from app.solicitudes.router import router as solicitudes_router
from app.solicitudes.router import SolicitudIn
from app.solicitudes.models import Solicitud
from app.solicitudes.service import crear_borrador, confirmar
from app.notificaciones.models import Notificacion



def _alumno_headers(email="ana@example.com"):
    token = jwt.encode({"sub": email, "exp": 9999999999}, get_settings().secret_key, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}
def _ids(db: Session) -> dict:
    conv = db.query(Convocatoria).filter_by(nombre="Convocatoria 2026").one()
    car = db.query(Carrera).filter_by(codigo="CP").one()
    return {"convocatoria_id": conv.id, "carrera_id": car.id}


def test_borrador_y_confirmacion(db: Session):
    seed_catalogos(db)
    db.add(Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                  email="ana@example.com", celular="+5493815555555"))
    db.commit()
    payload = {"apellido": "Pérez", "nombres": "Ana", "dni": "30123456",
               "email": "ana@example.com", "celular": "+5493815555555",
               **_ids(db), "tipo_ingresante": "nuevo"}
    sol = crear_borrador(db, "ana@example.com", payload)
    assert sol.estado == "BORRADOR" and sol.numero is None
    assert db.query(Notificacion).filter_by(
        solicitud_id=sol.id, evento="SOLICITUD_CREADA").count() == 1
    with pytest.raises(ValueError, match="requisitos pendientes"):
        confirmar(db, sol.id, sol.version)


def test_student_request_contract_does_not_accept_convocatoria_id():
    with pytest.raises(Exception):
        SolicitudIn(
            apellido="A", nombres="B", dni="1", email="a@example.com",
            celular="1", carrera_id=1, tipo_ingresante="nuevo",
            acepta_declaracion=True, convocatoria_id=999,
        )


def test_http_creation_uses_server_active_convocatoria_and_rejects_tampering(db: Session):
    active = Convocatoria(
        nombre="Activa", anio=2027, activa=True,
    )
    career = Carrera(nombre="Sistemas", codigo="HTTP", activa=True)
    db.add_all([active, career])
    db.commit()
    app = FastAPI()
    app.include_router(solicitudes_router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    payload = {
        "apellido": "Pérez", "nombres": "Ana", "dni": "30123456",
        "email": "http-create@example.com", "celular": "1",
        "carrera_id": career.id, "tipo_ingresante": "nuevo",
        "acepta_declaracion": True,
    }
    response = client.post("/solicitudes", json=payload,
                           headers=_alumno_headers(payload["email"]))
    assert response.status_code == 200, response.text
    assert response.json()["convocatoria_id"] == active.id

    tampered = {**payload, "dni": "30123457", "convocatoria_id": active.id + 999}
    response = client.post("/solicitudes", json=tampered,
                           headers=_alumno_headers(payload["email"]))
    assert response.status_code == 422
    assert db.query(Solicitud).filter_by(dni="30123457").count() == 0

def test_numero_y_transicion(db: Session):
    seed_catalogos(db)
    db.add(Alumno(apellido="López", nombres="Luis", dni="32123456",
                  email="luis@example.com", celular="+5493815555555"))
    db.commit()
    payload = {"apellido": "López", "nombres": "Luis", "dni": "32123456",
               "email": "luis@example.com", "celular": "+5493815555555",
               **_ids(db), "tipo_ingresante": "nuevo"}
    sol = crear_borrador(db, "luis@example.com", payload)
    # Sin documentos no confirma; se verifica el formato del número con un estado forzado.
    from app.solicitudes.service import _siguiente_numero
    numero = _siguiente_numero(db, 2026, 1)
    assert numero.startswith("FACE-2026-") and len(numero) == 15

def test_rechaza_version_obsoleta(db: Session):
    seed_catalogos(db)
    db.add(Alumno(apellido="Gómez", nombres="Pedro", dni="33123456",
                  email="pedro@example.com", celular="+5493815555555"))
    db.commit()
    payload = {"apellido": "Gómez", "nombres": "Pedro", "dni": "33123456",
               "email": "pedro@example.com", "celular": "+5493815555555",
               **_ids(db), "tipo_ingresante": "nuevo"}
    sol = crear_borrador(db, "pedro@example.com", payload)
    with pytest.raises(ValueError, match="versión obsoleta"):
        confirmar(db, sol.id, sol.version + 1)


def test_borrador_puede_seleccionar_y_reemplazar_bloque_de_su_carrera(db: Session):
    seed_catalogos(db)
    conv = db.query(Convocatoria).filter_by(nombre="Convocatoria 2026").one()
    car = db.query(Carrera).filter_by(codigo="CP").one()
    bloque_a = Bloque(convocatoria_id=conv.id, carrera_id=car.id, nombre="A",
                      cupo_inicial=2, activo=True)
    bloque_b = Bloque(convocatoria_id=conv.id, carrera_id=car.id, nombre="B",
                      cupo_inicial=2, activo=True)
    db.add_all([bloque_a, bloque_b])
    db.commit()
    sol = crear_borrador(db, "bloque@example.com", {
        "apellido": "Bloque", "nombres": "Ana", "dni": "40123456",
        "email": "bloque@example.com", "celular": "1", **_ids(db),
        "tipo_ingresante": "nuevo"})

    from app.solicitudes.service import seleccionar_bloque
    seleccionar_bloque(db, sol.id, bloque_a.id)
    assert db.get(type(sol), sol.id).bloque_id == bloque_a.id
    seleccionar_bloque(db, sol.id, bloque_b.id)
    assert db.get(type(sol), sol.id).bloque_id == bloque_b.id


def _borrador_con_requisitos(db: Session, dni: str, email: str):
    seed_catalogos(db)
    db.add(Alumno(apellido="Éxito", nombres="Ana", dni=dni,
                  email=email, celular="+5493815555559"))
    db.commit()
    ids = _ids(db)
    sol = crear_borrador(db, email, {
        "apellido": "Éxito", "nombres": "Ana", "dni": dni, "email": email,
        "celular": "+5493815555559", **ids, "tipo_ingresante": "nuevo"})
    block = Bloque(convocatoria_id=ids["convocatoria_id"], carrera_id=ids["carrera_id"],
                   nombre="Bloque único", cupo_inicial=2, activo=True)
    db.add(block)
    db.flush()
    sol.bloque_id = block.id
    requisitos = db.query(RequisitoDocumental).filter_by(
        convocatoria_id=ids["convocatoria_id"], carrera_id=ids["carrera_id"],
        tipo_ingresante="nuevo").all()
    db.add_all(Documento(solicitud_id=sol.id,
                         tipo_documento_id=r.tipo_documento_id,
                         estado="RECIBIDO") for r in requisitos)
    db.commit()
    return sol


def test_confirmacion_exitosa_genera_numero_e_historial(db: Session):
    sol = _borrador_con_requisitos(db, "36123456", "exito@example.com")
    llamados = []
    confirmada = confirmar(db, sol.id, sol.version, on_confirm=llamados.append)
    assert confirmada.estado == "RECIBIDA"
    assert confirmada.numero.startswith("FACE-2026-") and len(confirmada.numero) == 15
    assert llamados == [sol.id]
    hist = db.query(HistorialEstado).filter_by(solicitud_id=sol.id).one()
    assert hist.estado_anterior == "BORRADOR" and hist.estado_nuevo == "RECIBIDA"


def test_request_reads_include_block_and_schedules(db: Session):
    sol = _borrador_con_requisitos(db, "36123457", "response@example.com")
    materia = Materia(nombre="Matemática")
    db.add(materia)
    db.flush()
    db.add(BloqueMateriaHorario(
        bloque_id=sol.bloque_id, materia_id=materia.id, dia_semana=1,
        hora_inicio=time(8), hora_fin=time(10)))
    db.commit()
    app = FastAPI()
    app.include_router(solicitudes_router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    headers = _alumno_headers("response@example.com")

    for path in ("/solicitudes/mia", f"/solicitudes/{sol.id}"):
        body = client.get(path, headers=headers).json()
        assert body["bloque"] == "Bloque único"
        assert body["horarios"][0]["materia"] == "Matemática"

    selected = client.put(
        f"/solicitudes/{sol.id}/bloque",
        json={"bloque_id": sol.bloque_id},
        headers=headers,
    )
    assert selected.status_code == 200
    assert selected.json()["horarios"][0]["hora_inicio"] == "08:00:00"


def test_get_draft_serializes_sqlalchemy_birth_date_and_preserves_iso_value(db: Session):
    sol = _borrador_con_requisitos(db, "36123458", "birth-date@example.com")
    alumno = db.get(Alumno, sol.alumno_id)
    alumno.fecha_nacimiento = date(2001, 2, 3)
    db.flush()
    app = FastAPI()
    app.include_router(solicitudes_router)
    app.dependency_overrides[get_db] = lambda: db
    response = TestClient(app).get(
        f"/solicitudes/{sol.id}", headers=_alumno_headers("birth-date@example.com"))
    assert response.status_code == 200
    assert response.json()["fecha_nacimiento"] == "2001-02-03"


def test_rechaza_confirmacion_duplicada(db: Session):
    sol = _borrador_con_requisitos(db, "37123456", "dup@example.com")
    primera = confirmar(db, sol.id, sol.version)
    with pytest.raises(ValueError, match="solicitud no confirmable"):
        confirmar(db, sol.id, primera.version)
    assert db.query(HistorialEstado).filter_by(solicitud_id=sol.id).count() == 1


def test_endpoint_confirmar_409_y_404(db: Session):
    sol = _borrador_con_requisitos(db, "38123456", "http@example.com")
    app = FastAPI()
    app.include_router(solicitudes_router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    assert client.get("/solicitudes/999999", headers=_alumno_headers("http@example.com")).status_code == 404
    respuesta = client.post(f"/solicitudes/{sol.id}/confirmar",
                            json={"version": sol.version + 1}, headers=_alumno_headers("http@example.com"))
    assert respuesta.status_code == 409

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
import jwt
from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria
from app.catalogos.academic_models import Bloque, BloqueCupoIncremento, BloqueMateriaHorario, Materia
from app.infra.config import get_settings
from app.infra.db import get_db
from app.reportes.router import admin_router, router
from app.solicitudes.models import Solicitud
from zipfile import ZipFile
from io import BytesIO
from xml.etree import ElementTree
from sqlalchemy import event


def _admin_headers():
    token = jwt.encode({"sub": "admin@face.unt.edu.ar", "rol": "admin"},
                       get_settings().secret_key, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


def _agregar_admin(db: Session):
    db.add(Usuario(
        email="admin@face.unt.edu.ar",
        password_hash=None,
        rol="admin",
        activo=True,
    ))


def test_resumen(db: Session):
    _agregar_admin(db)
    conv = Convocatoria(nombre="2026-rep", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECOREP", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                    email="ana-rep@example.com", celular="+5493815555555")
    db.add_all([conv, car, alumno])
    db.flush()
    db.add(Solicitud(numero="FACE-2026-90005", alumno_id=alumno.id,
                     convocatoria_id=conv.id, carrera_id=car.id,
                     tipo_ingresante="nuevo", dni=alumno.dni, estado="EN_AUDITORIA"))
    db.commit()
    app = FastAPI()
    app.include_router(router)
    app.include_router(admin_router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    data = client.get("/reportes/resumen", headers=_admin_headers()).json()
    assert data["por_estado"]["EN_AUDITORIA"] == 1
    assert data["total"] >= 1
    assert data["por_carrera"] == [{"carrera": "Economía", "total": 1}]


def test_exportaciones_filtradas_comparten_columnas_bloque_horarios_cupos_y_fechas(
        db: Session):
    _agregar_admin(db)
    db.flush()
    conv = Convocatoria(nombre="2026-export", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECOEXP", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123458",
                    email="ana-export@example.com")
    materia = Materia(nombre="Economía")
    db.add_all([conv, car, alumno, materia])
    db.flush()
    bloque = Bloque(convocatoria_id=conv.id, carrera_id=car.id, nombre="Mañana",
                    cupo_inicial=10, activo=True)
    db.add(bloque)
    db.flush()
    db.add(BloqueMateriaHorario(bloque_id=bloque.id, materia_id=materia.id,
                                dia_semana=1, hora_inicio="08:00", hora_fin="10:00"))
    db.add(Solicitud(numero="FACE-2026-90009", alumno_id=alumno.id,
                     convocatoria_id=conv.id, carrera_id=car.id, bloque_id=bloque.id,
                     tipo_ingresante="nuevo", dni=alumno.dni, estado="RECIBIDA"))
    db.commit()
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    params = {"convocatoria_id": conv.id, "carrera_id": car.id,
              "bloque_id": bloque.id, "estado": "RECIBIDA"}

    statements = []
    listener = lambda *args: statements.append(args)
    event.listen(db.bind, "before_cursor_execute", listener)
    csv_response = client.get("/reportes/export.csv", params=params,
                              headers=_admin_headers())
    event.remove(db.bind, "before_cursor_execute", listener)
    assert csv_response.status_code == 200
    assert "Alumno" in csv_response.text
    assert "Cupo inicial" in csv_response.text
    assert "Materia" in csv_response.text
    assert "Pérez" in csv_response.text and "Mañana" in csv_response.text
    assert "08:00" in csv_response.text
    assert len(statements) <= 8

    xlsx_response = client.get("/reportes/export.xlsx", params=params,
                               headers=_admin_headers())
    assert xlsx_response.status_code == 200
    with ZipFile(BytesIO(xlsx_response.content)) as archive:
        assert "xl/worksheets/sheet1.xml" in archive.namelist()
        assert "Alumno" in archive.read("xl/worksheets/sheet1.xml").decode()
        root_rels = ElementTree.fromstring(archive.read("_rels/.rels"))
        workbook_rels = ElementTree.fromstring(
            archive.read("xl/_rels/workbook.xml.rels")
        )
        ns = {"r": "http://schemas.openxmlformats.org/package/2006/relationships"}
        assert root_rels.find("r:Relationship", ns).attrib["Target"] == "xl/workbook.xml"
        assert workbook_rels.find("r:Relationship", ns).attrib["Target"] == "worksheets/sheet1.xml"
        ElementTree.fromstring(archive.read("xl/workbook.xml"))
        ElementTree.fromstring(archive.read("xl/worksheets/sheet1.xml"))

    pdf_response = client.get("/reportes/export.pdf", params=params,
                              headers=_admin_headers())
    assert pdf_response.status_code == 200
    assert pdf_response.content.startswith(b"%PDF")
    for field in (b"30123458", b"ana-export@example.com", b"RECIBIDA",
                  b"10", b"8", b"2026"):
        assert field in pdf_response.content


def test_resumen_conserva_agregados_y_expone_cupo_y_horarios(db: Session):
    _agregar_admin(db)
    db.flush()
    conv = Convocatoria(nombre="2026-bloques-rep", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECOB", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123457",
                    email="ana-bloques-rep@example.com")
    db.add_all([conv, car, alumno])
    db.flush()
    materia = Materia(nombre="Economía")
    bloque = Bloque(convocatoria_id=conv.id, carrera_id=car.id, nombre="Tarde",
                    cupo_inicial=10, activo=True)
    db.add_all([materia, bloque])
    db.flush()
    db.add(BloqueMateriaHorario(bloque_id=bloque.id, materia_id=materia.id,
                                dia_semana=2, hora_inicio="14:00", hora_fin="16:00"))
    db.add(BloqueCupoIncremento(bloque_id=bloque.id, fecha="2026-01-15",
                                cantidad=3, actor_usuario_id=db.query(Usuario).filter_by(
                                    email="admin@face.unt.edu.ar").one().id,
                                idempotency_key="report-1"))
    db.add(Solicitud(numero="FACE-2026-90008", alumno_id=alumno.id,
                     convocatoria_id=conv.id, carrera_id=car.id, bloque_id=bloque.id,
                     tipo_ingresante="nuevo", dni=alumno.dni, estado="EN_AUDITORIA"))
    db.commit()
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = lambda: db
    data = TestClient(app).get("/reportes/resumen", headers=_admin_headers()).json()
    fila = data["bloques"][0]
    assert data["total"] == 1 and data["por_estado"]["EN_AUDITORIA"] == 1
    assert fila["solicitudes"] == 1
    assert fila["cupo_inicial"] == 10
    assert fila["incrementos_cupo"] == 3
    assert fila["capacidad_efectiva"] == 13
    assert fila["ocupadas"] == 1 and fila["disponibles"] == 12
    assert fila["horarios"][0]["dia_semana"] == 2


def test_cierre_administrativo(db: Session):
    _agregar_admin(db)
    conv = Convocatoria(nombre="2026-cierre", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECOCI", activa=True)
    alumno = Alumno(apellido="López", nombres="Luis", dni="32123456",
                    email="luis-rep@example.com", celular="+5493815555555")
    db.add_all([conv, car, alumno])
    db.flush()
    sol = Solicitud(numero="FACE-2026-90006", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni,
                    estado="DOCUMENTACION_APROBADA")
    db.add(sol)
    db.commit()
    app = FastAPI()
    app.include_router(router)
    app.include_router(admin_router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    respuesta = client.post(f"/admin/solicitudes/{sol.id}/finalizar",
                            json={"actor": "admin"}, headers=_admin_headers())
    assert respuesta.status_code == 200
    assert respuesta.json()["estado"] == "FINALIZADA"


def test_rechazo_valida_motivo_y_estado_terminal(db: Session):
    _agregar_admin(db)
    conv = Convocatoria(nombre="2026-rechazo", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECORCH", activa=True)
    alumno = Alumno(apellido="López", nombres="Luis", dni="33123456",
                    email="luis-rechazo@example.com", celular="+5493815555555")
    db.add_all([conv, car, alumno])
    db.flush()
    sol = Solicitud(numero="FACE-2026-90007", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni, estado="RECIBIDA")
    db.add(sol)
    db.commit()
    app = FastAPI()
    app.include_router(admin_router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    url = f"/admin/solicitudes/{sol.id}/rechazar"
    assert client.post(url, json={"actor": "admin"}, headers=_admin_headers()).status_code == 422
    respuesta = client.post(url, json={"actor": "admin",
                                       "motivo": "Documentación incompleta"}, headers=_admin_headers())
    assert respuesta.status_code == 200
    assert respuesta.json()["estado"] == "RECHAZADA"
    # Un segundo rechazo sobre el estado terminal debe ser 409, no 500.
    segundo = client.post(url, json={"actor": "admin", "motivo": "reintento"}, headers=_admin_headers())
    assert segundo.status_code == 409

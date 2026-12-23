from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
import jwt
from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.catalogos.academic_models import Bloque, BloqueCupoIncremento, BloqueMateriaHorario, Materia
from app.infra.config import get_settings
from app.infra.db import get_db
from app.reportes.router import admin_router, router
from app.solicitudes.models import Solicitud
from zipfile import ZipFile
from io import BytesIO
from xml.etree import ElementTree
from sqlalchemy import event
from datetime import datetime
from app.admin_ops.models import AuditoriaOperacion
from app.documentos.models import Documento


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


def test_dashboard_operativo_expone_metricas_y_aplica_todos_los_filtros(db: Session):
    """The operational dashboard is one filtered, stable administrative projection."""
    _agregar_admin(db)
    conv = Convocatoria(nombre="2026-dashboard", anio=2026, activa=True)
    otra_conv = Convocatoria(nombre="2025-dashboard", anio=2025, activa=False)
    carrera = Carrera(nombre="Economía", codigo="ECODASH", activa=True)
    otra_carrera = Carrera(nombre="Derecho", codigo="DERDASH", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123459",
                    email="ana-dashboard@example.com")
    db.add_all([conv, otra_conv, carrera, otra_carrera, alumno])
    db.flush()
    tipo_dni, tipo_titulo = [
        TipoDocumento(codigo="DASH-DNI", nombre="DNI"),
        TipoDocumento(codigo="DASH-TITULO", nombre="Título"),
    ]
    db.add_all([tipo_dni, tipo_titulo])
    db.flush()
    bloque = Bloque(convocatoria_id=conv.id, carrera_id=carrera.id, nombre="Mañana",
                    cupo_inicial=2, activo=True)
    otro_bloque = Bloque(convocatoria_id=otra_conv.id, carrera_id=otra_carrera.id,
                         nombre="Excluir", cupo_inicial=10, activo=True)
    db.add_all([bloque, otro_bloque])
    db.flush()
    sol = Solicitud(numero="FACE-2026-90010", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=carrera.id, bloque_id=bloque.id,
                    tipo_ingresante="nuevo", dni=alumno.dni, estado="RECIBIDA",
                    created_at=datetime(2026, 2, 3, 10))
    excluded = Solicitud(numero="FACE-2025-90010", alumno_id=alumno.id,
                         convocatoria_id=otra_conv.id, carrera_id=otra_carrera.id,
                         bloque_id=otro_bloque.id, tipo_ingresante="nuevo",
                         dni="30123460", estado="RECHAZADA",
                         created_at=datetime(2025, 2, 3, 10))
    db.add_all([sol, excluded])
    db.flush()
    db.add_all([
        Documento(solicitud_id=sol.id, tipo_documento_id=tipo_dni.id, estado="PENDIENTE"),
        Documento(solicitud_id=sol.id, tipo_documento_id=tipo_titulo.id, estado="OBSERVADO"),
        AuditoriaOperacion(entidad="solicitud", entidad_id=sol.id, accion="TRANSFERENCIA",
                           actor_usuario_id=db.query(Usuario).filter_by(
                               email="admin@face.unt.edu.ar").one().id,
                           motivo="ajuste"),
        AuditoriaOperacion(entidad="alumno", entidad_id=sol.id, accion="NO_INCLUIR",
                           actor_usuario_id=db.query(Usuario).filter_by(
                               email="admin@face.unt.edu.ar").one().id),
    ])
    sol.declaracion_aceptada_en = datetime(2026, 2, 3, 12)
    db.commit()

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    response = client.get(
        "/reportes/dashboard",
        params={"convocatoria_id": conv.id, "carrera_id": carrera.id,
                "bloque_id": bloque.id, "desde": "2026-02-01", "hasta": "2026-02-04"},
        headers=_admin_headers(),
    )
    assert response.status_code == 200
    data = response.json()
    assert data["total_solicitudes"] == 1
    assert data["solicitudes_por_estado"] == [{"estado": "RECIBIDA", "total": 1}]
    assert data["alumnos_por_carrera"] == [{"carrera": "Economía", "total": 1}]
    assert data["ocupacion_bloques"][0]["bloque"] == "Mañana"
    assert data["ocupacion_bloques"][0]["ocupadas"] == 1
    assert data["documentos"]["pendientes"] == 1
    assert data["documentos"]["observados"] == 1
    assert data["confirmaciones_diarias"] == [{"fecha": "2026-02-03", "total": 1}]
    assert data["cambios_administrativos"][0]["accion"] == "TRANSFERENCIA"
    assert len(data["cambios_administrativos"]) == 1


def test_dashboard_operativo_deniega_auditor_y_preserva_resumen(db: Session):
    _agregar_admin(db)
    db.commit()
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    auditor = jwt.encode({"sub": "auditor@face.unt.edu.ar", "rol": "auditor"},
                         get_settings().secret_key, algorithm="HS256")
    assert client.get("/reportes/dashboard",
                      headers={"Authorization": f"Bearer {auditor}"}).status_code == 403
    resumen = client.get("/reportes/resumen", headers=_admin_headers())
    assert resumen.status_code == 200
    assert {
        "total", "por_estado", "por_carrera", "por_bloque", "bloques",
        "notificaciones_enviadas", "notificaciones_fallidas",
    } <= resumen.json().keys()


def test_dashboard_cuenta_alumnos_distintos_y_filtra_cada_dimension_independientemente(
        db: Session):
    _agregar_admin(db)
    conv = Convocatoria(nombre="2026-dashboard-filtros", anio=2026, activa=True)
    otra_conv = Convocatoria(nombre="2025-dashboard-filtros", anio=2025, activa=False)
    carrera = Carrera(nombre="Economía", codigo="ECOFILTER", activa=True)
    otra_carrera = Carrera(nombre="Derecho", codigo="DERFILTER", activa=True)
    ana = Alumno(apellido="Pérez", nombres="Ana", dni="30123461",
                 email="ana-dashboard-filtros@example.com")
    luis = Alumno(apellido="López", nombres="Luis", dni="30123462",
                  email="luis-dashboard-filtros@example.com")
    db.add_all([conv, otra_conv, carrera, otra_carrera, ana, luis])
    db.flush()
    bloque = Bloque(convocatoria_id=conv.id, carrera_id=carrera.id, nombre="Mañana",
                    cupo_inicial=2, activo=True)
    otro_bloque = Bloque(convocatoria_id=otra_conv.id, carrera_id=otra_carrera.id,
                         nombre="Tarde", cupo_inicial=4, activo=True)
    db.add_all([bloque, otro_bloque])
    db.flush()
    db.add_all([
        Solicitud(numero="FACE-2026-90011", alumno_id=ana.id,
                  convocatoria_id=conv.id, carrera_id=carrera.id, bloque_id=bloque.id,
                  tipo_ingresante="nuevo", dni=ana.dni, estado="RECIBIDA",
                  created_at=datetime(2026, 2, 3, 10)),
        # Same student, different request: career metric must remain one student.
        Solicitud(numero="FACE-2026-90012", alumno_id=ana.id,
                  convocatoria_id=conv.id, carrera_id=carrera.id, bloque_id=bloque.id,
                  tipo_ingresante="nuevo", dni="30123463", estado="BORRADOR",
                  created_at=datetime(2026, 2, 4, 10)),
        Solicitud(numero="FACE-2025-90011", alumno_id=luis.id,
                  convocatoria_id=otra_conv.id, carrera_id=otra_carrera.id,
                  bloque_id=otro_bloque.id, tipo_ingresante="nuevo", dni=luis.dni,
                  estado="RECIBIDA", created_at=datetime(2025, 3, 3, 10)),
    ])
    db.commit()
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)

    def dashboard(**params):
        response = client.get("/reportes/dashboard", params=params,
                              headers=_admin_headers())
        assert response.status_code == 200
        return response.json()

    by_convocatoria = dashboard(convocatoria_id=conv.id)
    by_carrera = dashboard(carrera_id=carrera.id)
    by_bloque = dashboard(bloque_id=bloque.id)
    by_dates = dashboard(desde="2026-02-01", hasta="2026-02-05")

    assert by_convocatoria["total_solicitudes"] == 2
    assert by_carrera["total_solicitudes"] == 2
    assert by_bloque["total_solicitudes"] == 2
    assert by_dates["total_solicitudes"] == 2
    assert by_convocatoria["alumnos_por_carrera"] == [{"carrera": "Economía", "total": 1}]
    occupancy = by_bloque["ocupacion_bloques"][0]
    assert occupancy["capacidad_efectiva"] == 2
    assert occupancy["ocupadas"] == 1
    assert occupancy["disponibles"] == 1

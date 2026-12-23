import io
import jwt
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.auth.deps import get_current_claims
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.documentos.models import Documento, DocumentoVersion
from app.historial.models import HistorialEstado
from app.infra.config import get_settings
from app.infra.db import get_db
from app.solicitudes.models import Solicitud
from app.solicitudes.router import router as solicitudes_router
from app.solicitudes.pdf import generar_constancia_pdf


def _alumno_headers(email="ana@example.com"):
    token = jwt.encode({"sub": email, "exp": 9999999999}, get_settings().secret_key, algorithm="HS256")
    return {"Authorization": f"Bearer {token}"}


def _staff_headers(email: str, role: str) -> dict[str, str]:
    token = jwt.encode(
        {"sub": email, "rol": role, "exp": 9999999999},
        get_settings().secret_key,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


def _app(db: Session):
    app = FastAPI()
    app.include_router(solicitudes_router)
    app.dependency_overrides[get_db] = lambda: db
    return app


def _escenario(db: Session, *, estado="DOCUMENTACION_APROBADA", email="ana@example.com", dni="30123456"):
    conv = Convocatoria(nombre="2026-const", anio=2026, activa=True)
    car = Carrera(nombre="Contador", codigo="CPCONST", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni=dni,
                    email=email, celular="+5493815555555")
    td = TipoDocumento(codigo="dni_const", nombre="DNI frente y dorso")
    db.add_all([conv, car, alumno, td])
    db.flush()
    sol = Solicitud(numero="FACE-2026-99001", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni, estado=estado)
    db.add(sol)
    db.flush()
    doc = Documento(solicitud_id=sol.id, tipo_documento_id=td.id, estado="APROBADO")
    db.add(doc)
    db.flush()
    ver = DocumentoVersion(documento_id=doc.id, numero=1, object_key="docs/test.pdf",
                           mime="application/pdf", bytes=100, checksum="abc123",
                           creado_por=email)
    db.add(ver)
    db.flush()
    doc.version_vigente_id = ver.id
    db.commit()
    return sol, doc


def test_constancia_pdf_para_dueno_aprobada(db: Session):
    sol, _ = _escenario(db)
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/constancia", headers=_alumno_headers())
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/pdf")
    assert "private, no-store" in r.headers.get("cache-control", "")
    assert r.content.startswith(b"%PDF")
    assert len(r.content) > 500


def test_constancia_renderiza_bloque_y_todos_sus_horarios():
    pdf = generar_constancia_pdf({
        "solicitud": {"numero": "FACE-2026-1", "estado": "FINALIZADA",
                      "carrera": "Contador", "bloque": "Turno mañana"},
        "alumno": {"apellido": "Pérez", "nombres": "Ana", "dni": "1",
                   "email": "ana@example.com"},
        "horarios": [
            {"materia": "Matemática", "dia_semana": 1,
             "hora_inicio": "08:00:00", "hora_fin": "10:00:00"},
            {"materia": "Derecho", "dia_semana": 2,
             "hora_inicio": "10:00:00", "hora_fin": "12:00:00"},
        ],
        "documentos": [],
    }, "https://example.test/seguimiento")
    assert b"Turno ma" in pdf
    assert b"Matem" in pdf and b"Derecho" in pdf


def test_constancia_permitida_en_finalizada(db: Session):
    sol, _ = _escenario(db, estado="FINALIZADA", email="fin@example.com", dni="30123457")
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/constancia", headers=_alumno_headers("fin@example.com"))
    assert r.status_code == 200
    assert r.content.startswith(b"%PDF")


def test_constancia_rechaza_estado_no_permitido(db: Session):
    sol, _ = _escenario(db, estado="EN_AUDITORIA", email="aud@example.com", dni="30123458")
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/constancia", headers=_alumno_headers("aud@example.com"))
    assert r.status_code == 409


def test_constancia_rechaza_otro_alumno(db: Session):
    sol, _ = _escenario(db)
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/constancia", headers=_alumno_headers("otro@example.com"))
    assert r.status_code == 403


def test_constancia_disponible_para_admin_y_auditor(db: Session):
    sol, _ = _escenario(db, email="staff-alumno@example.com")
    admin = Usuario(
        email="admin@face.unt.edu.ar", password_hash=None, rol="admin", activo=True
    )
    auditor = Usuario(
        email="auditor@face.unt.edu.ar", password_hash=None, rol="auditor", activo=True
    )
    db.add_all([admin, auditor])
    db.commit()
    client = TestClient(_app(db))

    for email, role in (
        ("admin@face.unt.edu.ar", "admin"),
        ("auditor@face.unt.edu.ar", "auditor"),
    ):
        response = client.get(
            f"/solicitudes/{sol.id}/constancia",
            headers=_staff_headers(email, role),
        )
        assert response.status_code == 200, response.text
        assert response.content.startswith(b"%PDF")


def test_detalle_alumno_devuelve_resumen_y_archivos(db: Session):
    sol, doc = _escenario(db, email="det@example.com", dni="30123459")
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/detalle-alumno", headers=_alumno_headers("det@example.com"))
    assert r.status_code == 200
    body = r.json()
    assert body["solicitud"]["id"] == sol.id
    assert body["solicitud"]["estado"] == "DOCUMENTACION_APROBADA"
    assert body["alumno"]["dni"] == "30123459"
    assert body["alumno"]["email"] == "det@example.com"
    assert len(body["documentos"]) == 1
    assert body["documentos"][0]["documento_id"] == doc.id
    assert body["documentos"][0]["nombre"] == "DNI frente y dorso"
    assert body["documentos"][0]["estado"] == "APROBADO"


def test_detalle_alumno_rechaza_otro_alumno(db: Session):
    sol, _ = _escenario(db, email="det2@example.com", dni="30123460")
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/detalle-alumno", headers=_alumno_headers("otro@example.com"))
    assert r.status_code == 403


def test_comprobante_pdf_desde_recibida(db: Session):
    sol, _ = _escenario(db, estado="RECIBIDA", email="com@example.com", dni="30123461")
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/comprobante", headers=_alumno_headers("com@example.com"))
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("application/pdf")
    assert r.content.startswith(b"%PDF")
    assert "comprobante-FACE-2026-99001" in r.headers.get("content-disposition", "")


def test_comprobante_rechaza_borrador(db: Session):
    sol, _ = _escenario(db, estado="BORRADOR", email="bor@example.com", dni="30123462")
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/comprobante", headers=_alumno_headers("bor@example.com"))
    assert r.status_code == 409


def test_comprobante_rechaza_otro_alumno(db: Session):
    sol, _ = _escenario(db, estado="RECIBIDA", email="com2@example.com", dni="30123463")
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/comprobante", headers=_alumno_headers("otro@example.com"))
    assert r.status_code == 403


def test_historial_devuelve_eventos_ordenados(db: Session):
    sol, _ = _escenario(db, email="his@example.com", dni="30123464")
    db.add_all([
        HistorialEstado(solicitud_id=sol.id, estado_anterior=None,
                        estado_nuevo="RECIBIDA", actor="alumno"),
        HistorialEstado(solicitud_id=sol.id, estado_anterior="RECIBIDA",
                        estado_nuevo="EN_VALIDACION", actor="sistema"),
    ])
    db.commit()
    client = TestClient(_app(db))
    r = client.get(f"/solicitudes/{sol.id}/historial", headers=_alumno_headers("his@example.com"))
    assert r.status_code == 200
    eventos = r.json()
    assert [e["estado_nuevo"] for e in eventos] == [
        "CREACION_SOLICITUD", "DOCUMENTO_SUBIDO", "RECIBIDA",
        "EN_VALIDACION",
    ]
    assert eventos[0]["etiqueta"] == "Solicitud creada"
    assert eventos[1]["etiqueta"] == "Documento subido"
    assert eventos[2]["etiqueta"] == "Solicitud recibida"
    assert eventos[3]["actor"] == "Sistema"

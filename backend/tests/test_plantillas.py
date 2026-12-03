import time

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria
from app.infra.config import get_settings
from app.infra.db import get_db
from app.main import app
from app.notificaciones import templates
from app.notificaciones.events import publicar_evento
from app.notificaciones.models import PlantillaEmail
from app.notificaciones.plantillas import construir_mensaje, placeholders_desconocidos
from app.solicitudes.models import Solicitud


def _token(email: str, rol: str | None = "admin") -> str:
    payload = {"sub": email, "exp": int(time.time()) + 3600}
    if rol:
        payload["rol"] = rol
    return jwt.encode(payload, get_settings().secret_key, algorithm="HS256")


def _headers(email: str = "admin@face.unt.edu.ar", rol: str | None = "admin") -> dict[str, str]:
    return {"Authorization": f"Bearer {_token(email, rol)}"}


@pytest.fixture
async def client(db):
    db.add_all([
        Usuario(email="admin@face.unt.edu.ar", password_hash=None, rol="admin", activo=True),
        Usuario(email="auditor@face.unt.edu.ar", password_hash=None, rol="auditor", activo=True),
    ])
    db.commit()

    async def _get_db():
        yield db

    app.dependency_overrides[get_db] = _get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as http:
        yield http
    app.dependency_overrides.clear()


@pytest.fixture
def escenario(db):
    conv = Convocatoria(nombre="2026", anio=2026, activa=True)
    car = Carrera(nombre="Contador Público", codigo="CP", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                    email="ana@example.com")
    db.add_all([conv, car, alumno])
    db.flush()
    sol = Solicitud(numero="FACE-2026-00001", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni,
                    estado="PENDIENTE_ALUMNO")
    db.add(sol)
    db.commit()
    return alumno, sol


def test_sin_plantilla_guardada_usa_el_texto_actual(db, escenario):
    alumno, sol = escenario
    asunto, cuerpo = construir_mensaje(
        db, "OBSERVADA", alumno.nombres, sol.numero,
        {"observaciones": [{"nombre": "DNI", "motivo": "ilegible"}]})

    assert asunto == "Observaciones en su documentación – Preinscripción FACE"
    assert "1. DNI: ilegible" in cuerpo
    assert templates.URL_PORTAL in cuerpo
    assert sol.numero in cuerpo


def test_plantilla_guardada_reemplaza_variables(db, escenario):
    alumno, sol = escenario
    db.add(PlantillaEmail(
        evento="APROBADA",
        asunto="Aprobada {{solicitud_numero}}",
        cuerpo="Hola {{alumno_nombre}}, entrá a {{url_portal}}.",
        updated_by="admin@face.unt.edu.ar",
    ))
    db.commit()

    asunto, cuerpo = construir_mensaje(db, "APROBADA", alumno.nombres, sol.numero, {})

    assert asunto == f"Aprobada {sol.numero}"
    assert cuerpo == f"Hola Ana, entrá a {templates.URL_PORTAL}."


def test_placeholders_desconocidos_detecta_errores():
    assert placeholders_desconocidos("Hola {{alumno_nombre}}") == []
    assert placeholders_desconocidos("Hola {{nombre_malo}}") == ["nombre_malo"]


def test_el_envio_de_eventos_usa_la_plantilla_editada(db, escenario):
    alumno, sol = escenario
    db.add(PlantillaEmail(
        evento="APROBADA",
        asunto="Asunto propio",
        cuerpo="Cuerpo propio para {{alumno_nombre}}",
        updated_by="admin@face.unt.edu.ar",
    ))
    db.commit()

    ids = publicar_evento(db, sol.id, "APROBADA", {})

    from app.notificaciones.models import Notificacion
    fila = db.get(Notificacion, ids[0])
    assert fila.asunto == "Asunto propio"
    assert fila.cuerpo == "Cuerpo propio para Ana"


@pytest.mark.asyncio
async def test_listado_y_edicion_de_plantillas_exige_admin(client, db):
    assert (await client.get("/admin/plantillas")).status_code == 401
    assert (await client.get(
        "/admin/plantillas", headers=_headers("auditor@face.unt.edu.ar", "auditor")
    )).status_code == 403

    listado = await client.get("/admin/plantillas", headers=_headers())
    assert listado.status_code == 200
    data = listado.json()
    assert [p["evento"] for p in data["plantillas"]] == ["OBSERVADA", "APROBADA", "RECHAZADA"]
    assert "{{alumno_nombre}}" in data["plantillas"][0]["cuerpo"]
    assert {v["nombre"] for v in data["variables"]} >= {"alumno_nombre", "url_portal"}

    guardado = await client.put(
        "/admin/plantillas/APROBADA",
        json={"asunto": "Nuevo asunto", "cuerpo": "Hola {{alumno_nombre}}"},
        headers=_headers(),
    )
    assert guardado.status_code == 200
    assert guardado.json()["asunto"] == "Nuevo asunto"
    assert guardado.json()["updated_by"] == "admin@face.unt.edu.ar"
    assert db.query(PlantillaEmail).filter_by(evento="APROBADA").one().asunto == "Nuevo asunto"


@pytest.mark.asyncio
async def test_edicion_de_plantilla_valida_contenido(client, db):
    invalido = await client.put(
        "/admin/plantillas/APROBADA",
        json={"asunto": "Hola", "cuerpo": "Valor {{variable_inexistente}}"},
        headers=_headers(),
    )
    assert invalido.status_code == 422

    vacio = await client.put(
        "/admin/plantillas/APROBADA",
        json={"asunto": "   ", "cuerpo": "Texto"},
        headers=_headers(),
    )
    assert vacio.status_code == 422

    desconocido = await client.put(
        "/admin/plantillas/OTRO",
        json={"asunto": "Hola", "cuerpo": "Texto"},
        headers=_headers(),
    )
    assert desconocido.status_code == 404

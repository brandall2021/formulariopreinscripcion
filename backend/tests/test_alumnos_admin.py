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
from app.notificaciones.models import Notificacion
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
                    email="ana@example.com", celular="+5493815555555")
    db.add_all([conv, car, alumno])
    db.flush()
    sol = Solicitud(numero="FACE-2026-00001", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni,
                    estado="PENDIENTE_ALUMNO")
    db.add(sol)
    db.flush()
    noti = Notificacion(solicitud_id=sol.id, evento="OBSERVADA", canal="email",
                        destinatario="ana@example.com", estado="ENVIADA",
                        asunto="Observaciones en su documentación – Preinscripción FACE",
                        cuerpo="Texto original", idempotency_key="obs|1")
    db.add(noti)
    db.commit()
    return alumno, sol, noti


@pytest.mark.asyncio
async def test_busqueda_por_dni_exige_rol_administrativo(client, escenario):
    assert (await client.get("/alumnos?dni=30123456")).status_code == 401
    assert (await client.get(
        "/alumnos?dni=30123456", headers=_headers("alumno@example.com", None)
    )).status_code == 403
    assert (await client.get(
        "/alumnos?dni=30123456", headers=_headers("auditor@face.unt.edu.ar", "auditor")
    )).status_code == 200


@pytest.mark.asyncio
async def test_busqueda_devuelve_ficha_solicitudes_y_notificaciones(client, escenario):
    alumno, sol, noti = escenario
    r = await client.get("/alumnos?dni=30.123.456", headers=_headers())

    assert r.status_code == 200
    [ficha] = r.json()
    assert ficha["id"] == alumno.id
    assert ficha["nombres"] == "Ana"
    assert ficha["dni"] == "30123456"
    assert ficha["email"] == "ana@example.com"
    assert [s["numero"] for s in ficha["solicitudes"]] == ["FACE-2026-00001"]
    assert ficha["solicitudes"][0]["estado"] == "PENDIENTE_ALUMNO"
    assert ficha["solicitudes"][0]["carrera"] == "Contador Público"
    assert [n["evento"] for n in ficha["notificaciones"]] == ["OBSERVADA"]
    assert ficha["notificaciones"][0]["id"] == noti.id


@pytest.mark.asyncio
async def test_busqueda_valida_dni_y_devuelve_vacio_sin_coincidencias(client, escenario):
    assert (await client.get("/alumnos?dni=123", headers=_headers())).status_code == 422
    assert (await client.get("/alumnos?dni=99999999", headers=_headers())).json() == []


@pytest.mark.asyncio
async def test_busqueda_por_nombre_apellido_correo_y_dni_parcial(client, escenario):
    alumno, _, _ = escenario
    for consulta in ("Pérez", "ana", "ana@example", "1234"):
        r = await client.get(f"/alumnos?q={consulta}", headers=_headers())
        assert r.status_code == 200, consulta
        assert [ficha["id"] for ficha in r.json()] == [alumno.id], consulta
    assert (await client.get("/alumnos?q=a", headers=_headers())).status_code == 422
    assert (await client.get("/alumnos?q=12", headers=_headers())).status_code == 422


@pytest.mark.asyncio
async def test_patch_alumno_solo_admin_y_email_unico(client, db, escenario):
    alumno, _, _ = escenario
    otro = Alumno(apellido="Gómez", nombres="Luis", dni="28999888", email="luis@example.com")
    db.add(otro)
    db.commit()

    assert (await client.patch(
        f"/alumnos/{alumno.id}", json={"celular": "+5493814444444"},
        headers=_headers("auditor@face.unt.edu.ar", "auditor"),
    )).status_code == 403

    ok = await client.patch(
        f"/alumnos/{alumno.id}",
        json={"celular": " +5493814444444 ", "domicilio": "Av. Siempre Viva 742"},
        headers=_headers(),
    )
    assert ok.status_code == 200
    db.refresh(alumno)
    assert alumno.celular == "+5493814444444"
    assert alumno.domicilio == "Av. Siempre Viva 742"

    duplicado = await client.patch(
        f"/alumnos/{alumno.id}", json={"email": "luis@example.com"}, headers=_headers()
    )
    assert duplicado.status_code == 409

    invalido = await client.patch(
        f"/alumnos/{alumno.id}", json={"email": "sin-arroba"}, headers=_headers()
    )
    assert invalido.status_code == 422


@pytest.mark.asyncio
async def test_reenvio_de_notificacion_crea_copia_y_encola(client, db, escenario, monkeypatch):
    _, sol, original = escenario
    encoladas: list[int] = []

    class _FakeTask:
        def delay(self, notificacion_id: int):
            encoladas.append(notificacion_id)

    monkeypatch.setattr("worker.tasks.enviar_notificacion", _FakeTask())

    r = await client.post(
        f"/solicitudes/{sol.id}/notificaciones/reenviar",
        json={"evento": "OBSERVADA"},
        headers=_headers("auditor@face.unt.edu.ar", "auditor"),
    )
    assert r.status_code == 201
    nueva = db.query(Notificacion).filter(Notificacion.id != original.id).one()
    assert nueva.id == r.json()["id"]
    assert nueva.asunto == original.asunto
    assert nueva.cuerpo == original.cuerpo
    assert nueva.destinatario == "ana@example.com"
    assert nueva.estado == "PENDIENTE"
    assert nueva.idempotency_key != original.idempotency_key
    assert encoladas == [nueva.id]


@pytest.mark.asyncio
async def test_reenvio_valida_evento_y_existencia_previa(client, escenario):
    _, sol, _ = escenario

    assert (await client.post(
        f"/solicitudes/{sol.id}/notificaciones/reenviar",
        json={"evento": "APROBADA"}, headers=_headers(),
    )).status_code == 404

    assert (await client.post(
        f"/solicitudes/{sol.id}/notificaciones/reenviar",
        json={"evento": "INVENTADO"}, headers=_headers(),
    )).status_code == 422

    assert (await client.post(
        "/solicitudes/999/notificaciones/reenviar",
        json={"evento": "OBSERVADA"}, headers=_headers(),
    )).status_code == 404

    assert (await client.post(
        f"/solicitudes/{sol.id}/notificaciones/reenviar",
        json={"evento": "OBSERVADA"},
        headers=_headers("alumno@example.com", None),
    )).status_code == 403

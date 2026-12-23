import time
import logging

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria
from app.catalogos.academic_models import Bloque
from app.infra.config import get_settings
from app.infra.db import get_db
from app.main import app
from app.notificaciones.models import Notificacion
from app.admin_ops.models import AuditoriaOperacion, TransferenciaBloque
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
    [ficha] = r.json()["items"]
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
    assert (await client.get(
        "/alumnos?dni=99999999", headers=_headers()
    )).json()["items"] == []


@pytest.mark.asyncio
async def test_busqueda_por_nombre_apellido_correo_y_dni_parcial(client, escenario):
    alumno, _, _ = escenario
    for consulta in ("Pérez", "ana", "ana@example", "1234"):
        r = await client.get(f"/alumnos?q={consulta}", headers=_headers())
        assert r.status_code == 200, consulta
        assert [ficha["id"] for ficha in r.json()["items"]] == [alumno.id], consulta
    assert (await client.get("/alumnos?q=a", headers=_headers())).status_code == 422
    assert (await client.get("/alumnos?q=12", headers=_headers())).status_code == 422


@pytest.mark.asyncio
async def test_operaciones_filtra_pagina_transfiere_con_actor_autenticado_y_audita(
    client, db, escenario
):
    alumno, sol, _ = escenario
    bloque_origen = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Origen", cupo_inicial=5, activo=True,
    )
    bloque_destino = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Destino", cupo_inicial=5, activo=True,
    )
    db.add_all([bloque_origen, bloque_destino])
    db.flush()
    sol.bloque_id = bloque_origen.id
    sol.estado = "RECIBIDA"
    db.commit()

    listado = await client.get(
        "/admin/operaciones/alumnos",
        params={"q": alumno.dni, "convocatoria_id": sol.convocatoria_id,
                "carrera_id": sol.carrera_id, "bloque_id": bloque_origen.id,
                "estado": "RECIBIDA", "page": 1, "page_size": 1},
        headers=_headers(),
    )
    assert listado.status_code == 200, listado.text
    assert listado.json()["total"] == 1
    assert listado.json()["items"][0]["solicitud"]["id"] == sol.id

    admin = db.query(Usuario).filter_by(email="admin@face.unt.edu.ar").one()
    transfer = await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque",
        json={"bloque_nuevo_id": bloque_destino.id, "motivo": "Reorganización"},
        headers=_headers(),
    )
    assert transfer.status_code == 200, transfer.text
    assert transfer.json()["bloque_nuevo_id"] == bloque_destino.id
    audit = db.query(AuditoriaOperacion).one()
    transferencia = db.query(TransferenciaBloque).one()
    assert audit.actor_usuario_id == transferencia.actor_usuario_id
    assert transferencia.actor_usuario_id == admin.id


@pytest.mark.asyncio
async def test_operaciones_auditoria_y_alumnos_de_bloque_tienen_totales_y_orden(
    client, db, escenario
):
    _alumno, sol, _ = escenario
    bloque = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Asignado", cupo_inicial=2, activo=True,
    )
    db.add(bloque)
    db.flush()
    sol.bloque_id = bloque.id
    sol.estado = "RECIBIDA"
    db.commit()

    assigned = await client.get(
        f"/admin/bloques/{bloque.id}/alumnos", headers=_headers()
    )
    assert assigned.status_code == 200, assigned.text
    assert assigned.json()[0]["solicitud_id"] == sol.id

    audit = await client.get(
        "/admin/operaciones/auditoria",
        params={"entidad": "solicitud", "page": 1, "page_size": 10},
        headers=_headers(),
    )
    assert audit.status_code == 200, audit.text
    assert audit.json()["total"] == 0
    assert audit.json()["items"] == []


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


@pytest.mark.asyncio
async def test_listado_general_paginado_y_ordenado(client, db, escenario):
    db.add_all([
        Alumno(apellido="Alvarez", nombres="Zoe", dni="27111222",
               email="zoe@example.com"),
        Alumno(apellido="Zapata", nombres="Bruno", dni="35111222",
               email="bruno@example.com"),
    ])
    db.commit()

    response = await client.get(
        "/alumnos?page=1&page_size=2&estado=todos",
        headers=_headers(),
    )

    assert response.status_code == 200
    data = response.json()
    assert [item["apellido"] for item in data["items"]] == ["Alvarez", "Pérez"]
    assert data == {
        **data,
        "page": 1,
        "page_size": 2,
        "total": 3,
        "pages": 2,
    }


@pytest.mark.asyncio
async def test_filtros_estado_y_pagina_fuera_de_rango(client, db, escenario):
    inactivo = Alumno(apellido="Baja", nombres="Bea", dni="26111222",
                      email="baja@example.com", activo=False)
    db.add(inactivo)
    db.commit()

    activos = await client.get("/alumnos?estado=activos", headers=_headers())
    inactivos = await client.get("/alumnos?estado=inactivos", headers=_headers())
    fuera = await client.get(
        "/alumnos?estado=todos&page=99&page_size=1", headers=_headers()
    )

    assert all(item["activo"] for item in activos.json()["items"])
    assert [item["id"] for item in inactivos.json()["items"]] == [inactivo.id]
    assert fuera.json()["items"] == []
    assert fuera.json()["total"] == 2
    assert fuera.json()["pages"] == 2


@pytest.mark.asyncio
async def test_listado_valida_limites_de_paginacion(client, escenario):
    for query in ("page=0", "page_size=0", "page_size=101"):
        response = await client.get(f"/alumnos?{query}", headers=_headers())
        assert response.status_code == 422, query


@pytest.mark.asyncio
async def test_alta_normaliza_dni_y_correo(client, db):
    response = await client.post(
        "/alumnos",
        json={
            "apellido": "  Gómez ",
            "nombres": " Laura ",
            "dni": "30.123.456",
            "fecha_nacimiento": "2000-02-03",
            "email": " LAURA@Example.COM ",
            "celular": " 3815550000 ",
            "domicilio": " Calle 1 ",
            "discapacidad": True,
        },
        headers=_headers(),
    )

    assert response.status_code == 201
    assert response.json()["dni"] == "30123456"
    assert response.json()["email"] == "laura@example.com"
    alumno = db.get(Alumno, response.json()["id"])
    assert alumno.apellido == "Gómez"
    assert alumno.nombres == "Laura"
    assert alumno.activo is True


@pytest.mark.asyncio
async def test_alta_rechaza_letras_o_simbolos_en_dni(client):
    for dni in ("ABC30.123.456", "30-123-456"):
        response = await client.post(
            "/alumnos",
            json={
                "apellido": "Inválido",
                "nombres": "DNI",
                "dni": dni,
                "email": f"{dni[:2].lower()}@example.com",
            },
            headers=_headers(),
        )
        assert response.status_code == 422, dni


@pytest.mark.asyncio
async def test_alta_y_edicion_rechazan_dni_o_correo_duplicado(
    client, db, escenario
):
    alumno, _sol, _noti = escenario
    otro = Alumno(apellido="Otro", nombres="Alumno", dni="28999888",
                  email="otro@example.com")
    db.add(otro)
    db.commit()
    base = {
        "apellido": "Nuevo", "nombres": "Alumno", "dni": "30123456",
        "email": "nuevo@example.com",
    }

    assert (await client.post("/alumnos", json=base, headers=_headers())).status_code == 409
    assert (await client.post(
        "/alumnos", json={**base, "dni": "27999888", "email": "ana@example.com"},
        headers=_headers(),
    )).status_code == 409
    assert (await client.patch(
        f"/alumnos/{alumno.id}", json={"dni": otro.dni}, headers=_headers(),
    )).status_code == 409
    assert (await client.patch(
        f"/alumnos/{alumno.id}", json={"email": otro.email}, headers=_headers(),
    )).status_code == 409


@pytest.mark.asyncio
async def test_patch_completo_conserva_omitidos_y_solicitudes(client, db, escenario):
    alumno, sol, _noti = escenario

    response = await client.patch(
        f"/alumnos/{alumno.id}",
        json={
            "apellido": "  Pereira ",
            "nombres": " Ana María ",
            "dni": "30.123.456",
            "fecha_nacimiento": "1995-04-06",
            "discapacidad": True,
        },
        headers=_headers(),
    )

    assert response.status_code == 200
    db.refresh(alumno)
    assert alumno.apellido == "Pereira"
    assert alumno.nombres == "Ana María"
    assert alumno.email == "ana@example.com"
    assert alumno.celular == "+5493815555555"
    assert alumno.discapacidad is True
    assert [item["id"] for item in response.json()["solicitudes"]] == [sol.id]


@pytest.mark.asyncio
async def test_desactivar_y_reactivar_conserva_historial(client, db, escenario):
    alumno, sol, _noti = escenario

    baja = await client.post(
        f"/alumnos/{alumno.id}/desactivar", headers=_headers()
    )
    alta = await client.post(
        f"/alumnos/{alumno.id}/activar", headers=_headers()
    )

    assert baja.status_code == 200
    assert baja.json()["activo"] is False
    assert [item["id"] for item in baja.json()["solicitudes"]] == [sol.id]
    assert alta.status_code == 200
    assert alta.json()["activo"] is True
    assert db.get(Solicitud, sol.id) is not None


@pytest.mark.asyncio
async def test_auditor_no_puede_mutar_alumnos(client, escenario):
    alumno, _sol, _noti = escenario
    headers = _headers("auditor@face.unt.edu.ar", "auditor")
    payload = {
        "apellido": "Nuevo", "nombres": "Alumno",
        "dni": "27999888", "email": "nuevo@example.com",
    }

    responses = [
        await client.post("/alumnos", json=payload, headers=headers),
        await client.patch(f"/alumnos/{alumno.id}", json={"nombres": "Otra"}, headers=headers),
        await client.post(f"/alumnos/{alumno.id}/desactivar", headers=headers),
        await client.post(f"/alumnos/{alumno.id}/activar", headers=headers),
    ]
    assert [response.status_code for response in responses] == [403, 403, 403, 403]


@pytest.mark.asyncio
async def test_mutaciones_de_alumno_inexistente_devuelven_404(client):
    for method, path, body in (
        ("PATCH", "/alumnos/999999", {"nombres": "Nadie"}),
        ("POST", "/alumnos/999999/desactivar", None),
        ("POST", "/alumnos/999999/activar", None),
    ):
        response = await client.request(method, path, json=body, headers=_headers())
        assert response.status_code == 404
        assert response.json() == {"detail": "alumno no encontrado"}


@pytest.mark.asyncio
async def test_mutaciones_registran_actor_accion_y_objetivo(
    client, caplog
):
    caplog.set_level(logging.INFO, logger="app.alumnos")
    creado = await client.post(
        "/alumnos",
        json={
            "apellido": "Log", "nombres": "Alumno",
            "dni": "25999888", "email": "log@example.com",
        },
        headers=_headers(),
    )
    alumno_id = creado.json()["id"]
    await client.patch(
        f"/alumnos/{alumno_id}", json={"domicilio": "Calle 2"}, headers=_headers()
    )
    await client.post(f"/alumnos/{alumno_id}/desactivar", headers=_headers())

    texto = caplog.text
    assert "admin@face.unt.edu.ar" in texto
    assert str(alumno_id) in texto
    assert "crear" in texto
    assert "actualizar" in texto
    assert "desactivar" in texto
    assert "Bearer " not in texto

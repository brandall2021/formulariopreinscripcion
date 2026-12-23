import time
from datetime import date, datetime

import jwt
import pytest
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient

from app.alumnos.models import Alumno
from app.auditorias.models import Auditoria
from app.admin_ops.models import AuditoriaOperacion
from app.auth.deps import require_roles
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.catalogos.academic_service import convocatoria_abierta
from app.catalogos.academic_models import Bloque
from app.documentos.models import Documento, DocumentoVersion
from app.documentos.router import get_store
from app.infra.config import get_settings
from app.infra.db import get_db
from app.main import app
from app.solicitudes.models import Solicitud


class FakeStore:
    """No debe usarse: los tests solo ejercitan autorización."""


def _token(email: str, rol: str | None = "auditor") -> str:
    payload = {"sub": email, "exp": int(time.time()) + 3600}
    if rol is not None:
        payload["rol"] = rol
    return jwt.encode(payload, get_settings().secret_key, algorithm="HS256")


@pytest.fixture
async def client(db, monkeypatch):
    async def _get_db():
        yield db

    class NoopTask:
        def delay(self, *args, **kwargs):
            return None

    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_store] = lambda: FakeStore()
    monkeypatch.setattr("app.auditorias.router.enviar_notificacion", NoopTask())
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def escenario(db):
    conv = Convocatoria(nombre="2026-authz", anio=2026, activa=True)
    car = Carrera(nombre="Contador Público", codigo="CPA", activa=True)
    alumno = Alumno(apellido="Test", nombres="Authz", dni="30111222",
                    email="alumno-authz@example.com", celular="+5491100000000")
    td = TipoDocumento(codigo="dni", nombre="DNI")
    autenticado = Usuario(email="auditor-authz@example.com", password_hash="x",
                          rol="auditor", activo=True)
    otro = Usuario(email="auditor-otro@example.com", password_hash="x",
                   rol="auditor", activo=True)
    db.add_all([conv, car, alumno, td, autenticado, otro])
    db.flush()
    sol = Solicitud(numero="FACE-2026-99001", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni,
                    estado="EN_AUDITORIA")
    db.add(sol)
    db.flush()
    doc = Documento(solicitud_id=sol.id, tipo_documento_id=td.id,
                    estado="EN_REVISION", version=1)
    db.add(doc)
    db.flush()
    version = DocumentoVersion(documento_id=doc.id, numero=1,
                               object_key="test/dni/v1.pdf",
                               mime="application/pdf", bytes=1,
                               checksum="x", creado_por="test")
    db.add(version)
    db.flush()
    doc.version_vigente_id = version.id
    db.commit()
    return sol, doc, version, autenticado, otro


@pytest.mark.asyncio
async def test_auditoria_ignora_auditor_id_del_cliente(client, db, escenario):
    sol, doc, _version, autenticado, otro = escenario
    resp = await client.post(
        f"/auditorias/solicitudes/{sol.id}",
        json={
            "auditor_id": otro.id,
            "decisiones": [{"documento_id": doc.id, "version": doc.version,
                            "resultado": "APROBADO"}],
        },
        headers={"Authorization": f"Bearer {_token(autenticado.email)}"},
    )
    assert resp.status_code == 200, resp.text
    audit = db.query(Auditoria).one()
    assert audit.auditor_id == autenticado.id


@pytest.mark.asyncio
async def test_auditoria_sin_token_rechazada(client, escenario):
    sol, doc, _version, _autenticado, _otro = escenario
    resp = await client.post(
        f"/auditorias/solicitudes/{sol.id}",
        json={"decisiones": [{"documento_id": doc.id, "version": doc.version,
                              "resultado": "APROBADO"}]},
    )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_assigned_students_endpoint_is_protected_and_typed(client, db, escenario):
    sol, _doc, _version, _auditor, _otro = escenario
    block = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Bloque", cupo_inicial=2, activo=True,
    )
    db.add(block)
    db.flush()
    sol.bloque_id = block.id
    sol.estado = "RECIBIDA"
    db.commit()

    denied = await client.get(f"/admin/bloques/{block.id}/alumnos")
    assert denied.status_code == 401
    response = await client.get(
        f"/admin/bloques/{block.id}/alumnos",
        headers={"Authorization": f"Bearer {_token('auditor-authz@example.com')}"},
    )
    assert response.status_code == 200
    assert response.json()[0]["solicitud_id"] == sol.id
    assert response.json()[0]["estado"] == "RECIBIDA"


@pytest.mark.asyncio
async def test_admin_and_auditor_read_every_operations_endpoint_student_denied(
    client, db, escenario
):
    sol, _doc, _version, auditor, _otro = escenario
    admin = Usuario(email="operations-admin@example.com", password_hash="x",
                    rol="admin", activo=True)
    block = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Operaciones", cupo_inicial=2, activo=True,
    )
    db.add_all([admin, block])
    db.flush()
    sol.bloque_id = block.id
    db.commit()

    endpoints = [
        "/admin/operaciones/alumnos",
        f"/admin/bloques/{block.id}/alumnos",
        "/admin/operaciones/auditoria",
    ]
    student_headers = {
        "Authorization": f"Bearer {_token('student@example.com', None)}"
    }
    auditor_headers = {"Authorization": f"Bearer {_token(auditor.email)}"}
    admin_headers = {"Authorization": f"Bearer {_token(admin.email, 'admin')}"}
    for endpoint in endpoints:
        assert (await client.get(endpoint)).status_code == 401
        assert (await client.get(endpoint, headers=student_headers)).status_code == 403
        assert (await client.get(endpoint, headers=auditor_headers)).status_code == 200
        assert (await client.get(endpoint, headers=admin_headers)).status_code == 200


@pytest.mark.asyncio
async def test_operations_all_filters_totals_and_pagination_boundaries(
    client, db, escenario
):
    sol, _doc, _version, auditor, _otro = escenario
    block = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Filtro", cupo_inicial=2, activo=True,
    )
    db.add(block)
    db.flush()
    sol.bloque_id = block.id
    sol.estado = "RECIBIDA"
    sol.numero = "FILTER-001"
    db.commit()
    headers = {"Authorization": f"Bearer {_token(auditor.email)}"}
    params = {
        "q": "FILTER-001",
        "convocatoria_id": sol.convocatoria_id,
        "carrera_id": sol.carrera_id,
        "bloque_id": block.id,
        "estado": "RECIBIDA",
        "desde": sol.created_at.date().isoformat(),
        "hasta": sol.created_at.date().isoformat(),
        "page": 1,
        "page_size": 1,
    }
    response = await client.get("/admin/operaciones/alumnos", params=params,
                                headers=headers)
    assert response.status_code == 200, response.text
    assert response.json()["total"] == 1
    assert response.json()["pages"] == 1
    assert len(response.json()["items"]) == 1

    outside = await client.get(
        "/admin/operaciones/alumnos",
        params={**params, "q": "does-not-exist"},
        headers=headers,
    )
    assert outside.status_code == 200
    assert outside.json() == {
        "items": [], "page": 1, "page_size": 1, "total": 0, "pages": 0
    }
    for invalid in ("page=0", "page_size=0", "page_size=101"):
        assert (await client.get(
            f"/admin/operaciones/alumnos?{invalid}", headers=headers
        )).status_code == 422
    empty_page = await client.get(
        "/admin/operaciones/alumnos",
        params={**params, "page": 2},
        headers=headers,
    )
    assert empty_page.status_code == 200
    assert empty_page.json()["items"] == []
    assert empty_page.json()["total"] == 1
    assert empty_page.json()["pages"] == 1


@pytest.mark.asyncio
async def test_transfer_endpoint_denies_unauthenticated_student_and_auditor_but_allows_admin(
    client, db, escenario
):
    sol, _doc, _version, auditor, _otro = escenario
    admin = Usuario(email="transfer-access-admin@example.com", password_hash="x",
                    rol="admin", activo=True)
    block = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Transfer access", cupo_inicial=2, activo=True,
    )
    db.add_all([admin, block])
    db.flush()
    sol.bloque_id = None
    db.commit()
    payload = {"bloque_nuevo_id": block.id, "motivo": "Asignación administrativa"}

    assert (await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque", json=payload
    )).status_code == 401
    assert (await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque", json=payload,
        headers={"Authorization": f"Bearer {_token('student@example.com', None)}"},
    )).status_code == 403
    assert (await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque", json=payload,
        headers={"Authorization": f"Bearer {_token(auditor.email)}"},
    )).status_code == 403

    allowed = await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque", json=payload,
        headers={"Authorization": f"Bearer {_token(admin.email, 'admin')}"},
    )
    assert allowed.status_code == 200, allowed.text
    assert allowed.json()["bloque_nuevo_id"] == block.id


@pytest.mark.asyncio
async def test_operations_audit_filters_totals_pagination_and_stable_order(
    client, db, escenario
):
    _sol, _doc, _version, auditor, otro = escenario
    first = AuditoriaOperacion(
        entidad="solicitud", entidad_id=1, accion="TRANSFERENCIA_BLOQUE",
        actor_usuario_id=auditor.id, motivo="uno", created_at=datetime(2026, 1, 2),
    )
    second = AuditoriaOperacion(
        entidad="solicitud", entidad_id=2, accion="TRANSFERENCIA_BLOQUE",
        actor_usuario_id=auditor.id, motivo="dos", created_at=datetime(2026, 1, 3),
    )
    third = AuditoriaOperacion(
        entidad="alumno", entidad_id=3, accion="ACTUALIZAR",
        actor_usuario_id=otro.id, motivo="tres", created_at=datetime(2026, 1, 4),
    )
    db.add_all([first, second, third])
    db.commit()
    headers = {"Authorization": f"Bearer {_token(auditor.email)}"}

    base = await client.get("/admin/operaciones/auditoria", headers=headers)
    assert base.status_code == 200, base.text
    assert base.json()["total"] == 3
    assert base.json()["pages"] == 1
    assert [item["id"] for item in base.json()["items"]] == [third.id, second.id, first.id]

    paged = await client.get(
        "/admin/operaciones/auditoria",
        params={"page": 2, "page_size": 1},
        headers=headers,
    )
    assert paged.status_code == 200
    assert paged.json()["total"] == 3
    assert paged.json()["pages"] == 3
    assert [item["id"] for item in paged.json()["items"]] == [second.id]

    for params, expected in (
        ({"accion": "ACTUALIZAR"}, [third.id]),
        ({"actor_usuario_id": auditor.id}, [second.id, first.id]),
        ({"desde": "2026-01-03", "hasta": "2026-01-03"}, [second.id]),
    ):
        response = await client.get(
            "/admin/operaciones/auditoria", params=params, headers=headers
        )
        assert response.status_code == 200, response.text
        assert response.json()["total"] == len(expected)
        assert [item["id"] for item in response.json()["items"]] == expected


@pytest.mark.asyncio
async def test_transfer_endpoint_returns_validation_errors_and_never_uses_client_actor(
    client, db, escenario
):
    sol, _doc, _version, _auditor, _otro = escenario
    admin = Usuario(email="transfer-admin@example.com", password_hash="x",
                    rol="admin", activo=True)
    other_career = Carrera(nombre="Otra carrera", codigo="OTHER", activa=True)
    other_conv = Convocatoria(nombre="Otra convocatoria", anio=2030, activa=False)
    origin = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Origen API", cupo_inicial=3, activo=True,
    )
    target = Bloque(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        nombre="Destino API", cupo_inicial=1, activo=True,
    )
    db.add_all([admin, other_career, other_conv, origin, target])
    db.flush()
    sol.bloque_id = origin.id
    sol.estado = "RECIBIDA"
    db.commit()
    headers = {"Authorization": f"Bearer {_token(admin.email, 'admin')}"}

    missing_motive = await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque",
        json={"bloque_nuevo_id": target.id, "motivo": ""},
        headers=headers,
    )
    assert missing_motive.status_code == 422

    target.carrera_id = other_career.id
    db.commit()
    wrong_career = await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque",
        json={"bloque_nuevo_id": target.id, "motivo": "Cambio"},
        headers=headers,
    )
    assert wrong_career.status_code == 409

    target.carrera_id = sol.carrera_id
    target.convocatoria_id = other_conv.id
    db.commit()
    wrong_convocation = await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque",
        json={"bloque_nuevo_id": target.id, "motivo": "Cambio"},
        headers=headers,
    )
    assert wrong_convocation.status_code == 409

    target.convocatoria_id = sol.convocatoria_id
    target.cupo_inicial = 0
    db.commit()
    full = await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque",
        json={"bloque_nuevo_id": target.id, "motivo": "Cambio"},
        headers=headers,
    )
    assert full.status_code == 409

    sol.estado = "RECHAZADA"
    db.commit()
    rejected = await client.post(
        f"/admin/operaciones/solicitudes/{sol.id}/bloque",
        json={"bloque_nuevo_id": target.id, "motivo": "Cambio"},
        headers=headers,
    )
    assert rejected.status_code == 409


@pytest.mark.asyncio
async def test_auditoria_con_rol_alumno_rechazada(client, escenario):
    sol, doc, _version, _autenticado, _otro = escenario
    token = jwt.encode(
        {"sub": "alumno@example.com", "exp": int(time.time()) + 3600},
        get_settings().secret_key, algorithm="HS256")
    resp = await client.post(
        f"/auditorias/solicitudes/{sol.id}",
        json={"decisiones": [{"documento_id": doc.id, "version": doc.version,
                              "resultado": "APROBADO"}]},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 403


@pytest.mark.asyncio
async def test_validar_documento_requiere_autenticacion(client, escenario):
    _sol, _doc, version, _autenticado, _otro = escenario
    resp = await client.post(f"/documentos/{version.id}/validar")
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_usuario_desactivado_con_token_vigente_es_rechazado(
    client, db, escenario
):
    sol, doc, _version, autenticado, _otro = escenario
    autenticado.activo = False
    db.commit()

    resp = await client.post(
        f"/auditorias/solicitudes/{sol.id}",
        json={
            "decisiones": [{
                "documento_id": doc.id,
                "version": doc.version,
                "resultado": "APROBADO",
            }],
        },
        headers={"Authorization": f"Bearer {_token(autenticado.email)}"},
    )

    assert resp.status_code == 401
    assert resp.json() == {"detail": "usuario inactivo o no autorizado"}


@pytest.mark.asyncio
async def test_jwt_alumno_vigente_es_rechazado_si_fue_desactivado(
    client, db, escenario
):
    _sol, _doc, _version, _autenticado, _otro = escenario
    alumno = db.query(Alumno).filter_by(email="alumno-authz@example.com").one()
    alumno.activo = False
    db.commit()

    resp = await client.get(
        "/solicitudes/mia",
        headers={"Authorization": f"Bearer {_token(alumno.email, None)}"},
    )

    assert resp.status_code == 401
    assert resp.json() == {"detail": "alumno inactivo"}


@pytest.mark.asyncio
async def test_catalogo_bloques_publico_filtra_carrera_y_estado(client, db, escenario):
    _sol, _doc, _version, _auditor, _otro = escenario
    active = escenario[0].convocatoria_id
    carrera = escenario[0].carrera_id
    inactive = Convocatoria(nombre="Closed", anio=2025, activa=False)
    db.add(inactive)
    db.flush()
    db.add_all([
        Bloque(convocatoria_id=active, carrera_id=carrera, nombre="Visible",
               cupo_inicial=3, activo=True),
        Bloque(convocatoria_id=active, carrera_id=carrera, nombre="Oculto",
               cupo_inicial=3, activo=False),
        Bloque(convocatoria_id=inactive.id, carrera_id=carrera, nombre="Historical",
               cupo_inicial=3, activo=True),
    ])
    db.commit()
    resp = await client.get(f"/catalogos/bloques?carrera_id={carrera}")
    assert resp.status_code == 200, resp.text
    assert [item["nombre"] for item in resp.json()] == ["Visible"]


@pytest.mark.asyncio
async def test_auditor_puede_leer_pero_no_mutar_catalogos_admin(client, db, escenario):
    _sol, _doc, _version, auditor, _otro = escenario
    read = await client.get(
        "/admin/convocatorias",
        headers={"Authorization": f"Bearer {_token(auditor.email)}"},
    )
    assert read.status_code == 200
    write = await client.post(
        "/admin/convocatorias",
        json={"nombre": "No", "anio": 2027},
        headers={"Authorization": f"Bearer {_token(auditor.email)}"},
    )
    assert write.status_code == 403


@pytest.mark.asyncio
async def test_crear_convocatoria_activa_desactiva_la_anterior(client, db, escenario):
    _sol, _doc, _version, _auditor, _otro = escenario
    admin = Usuario(email="catalog-admin@example.com", password_hash="x",
                    rol="admin", activo=True)
    db.add(admin)
    db.commit()
    response = await client.post(
        "/admin/convocatorias",
        json={"nombre": "Nueva", "anio": 2027, "activa": True},
        headers={"Authorization": f"Bearer {_token(admin.email, 'admin')}"},
    )
    assert response.status_code == 200, response.text
    assert db.query(Convocatoria).filter_by(activa=True).count() == 1
    assert db.query(Convocatoria).filter_by(nombre="Nueva", activa=True).count() == 1


@pytest.mark.asyncio
async def test_convocatoria_dates_create_update_and_inclusive_boundary(client, db, escenario):
    _sol, _doc, _version, _auditor, _otro = escenario
    admin = Usuario(email="date-admin@example.com", password_hash="x",
                    rol="admin", activo=True)
    db.add(admin)
    db.commit()
    headers = {"Authorization": f"Bearer {_token(admin.email, 'admin')}"}
    created = await client.post(
        "/admin/convocatorias",
        json={
            "nombre": "Fechas", "anio": 2028,
            "fecha_apertura": "2028-01-01", "fecha_cierre": "2028-01-31",
        },
        headers=headers,
    )
    assert created.status_code == 200, created.text
    item = db.query(Convocatoria).filter_by(nombre="Fechas").one()
    assert (item.fecha_apertura, item.fecha_cierre) == ("2028-01-01", "2028-01-31")
    invalid = await client.patch(
        f"/admin/convocatorias/{item.id}",
        json={"fecha_apertura": "2028-02-01", "fecha_cierre": "2028-01-31"},
        headers=headers,
    )
    assert invalid.status_code == 422
    updated = await client.patch(
        f"/admin/convocatorias/{item.id}",
        json={"fecha_apertura": "2028-01-02", "fecha_cierre": "2028-02-01"},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert (item.fecha_apertura, item.fecha_cierre) == ("2028-01-02", "2028-02-01")
    assert convocatoria_abierta(item, date(2028, 2, 1))
    assert not convocatoria_abierta(item, date(2028, 2, 2))


@pytest.mark.asyncio
async def test_cupo_captura_admin_y_ocupacion_es_explicita(client, db, escenario):
    from app.catalogos.academic_models import Bloque

    sol, _doc, _version, _auditor, _otro = escenario
    admin = Usuario(email="quota-admin@example.com", password_hash="x",
                    rol="admin", activo=True)
    block = Bloque(convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
                   nombre="Quota", cupo_inicial=2, activo=True)
    db.add_all([admin, block])
    db.commit()
    response = await client.post(
        f"/admin/bloques/{block.id}/cupos",
        json={"cantidad": 3, "fecha": "2026-01-01", "idempotency_key": "api-key"},
        headers={"Authorization": f"Bearer {_token(admin.email, 'admin')}"},
    )
    assert response.status_code == 200, response.text
    assert response.json()["actor_usuario_id"] == admin.id
    occupancy = await client.get(
        f"/admin/bloques/{block.id}/ocupacion",
        headers={"Authorization": f"Bearer {_token(admin.email, 'admin')}"},
    )
    assert occupancy.status_code == 200
    assert occupancy.json()["capacidad_efectiva"] == 5
    assert occupancy.json()["disponibles"] == 5


@pytest.mark.asyncio
async def test_admin_activation_deactivation_and_missing_resources_status(client, db, escenario):
    _sol, _doc, _version, _auditor, _otro = escenario
    admin = Usuario(email="lifecycle-admin@example.com", password_hash="x",
                    rol="admin", activo=True)
    target = Convocatoria(nombre="Target", anio=2027, activa=False)
    db.add_all([admin, target])
    db.commit()
    headers = {"Authorization": f"Bearer {_token(admin.email, 'admin')}"}

    activated = await client.post(f"/admin/convocatorias/{target.id}/activar",
                                  headers=headers)
    assert activated.status_code == 200
    assert activated.json()["activa"] is True
    deactivated = await client.post(f"/admin/convocatorias/{target.id}/desactivar",
                                    headers=headers)
    assert deactivated.status_code == 200
    assert deactivated.json()["activa"] is False
    missing = await client.patch("/admin/convocatorias/99999",
                                 json={"nombre": "missing"}, headers=headers)
    assert missing.status_code == 404
    invalid_quota = await client.post(
        "/admin/bloques/99999/cupos",
        json={"cantidad": 0, "fecha": "2026-01-01", "idempotency_key": "bad"},
        headers=headers,
    )
    assert invalid_quota.status_code == 422


def test_admin_no_puede_usar_ruta_superadmin(db):
    guard = require_roles("superadmin")
    with pytest.raises(HTTPException) as error:
        guard(
            claims={"sub": "admin@face.unt.edu.ar", "rol": "admin"},
            db=db,
        )
    assert getattr(error.value, "status_code", None) == 403


def test_token_superadmin_requiere_rol_superadmin_en_cuenta_local(db):
    configured_email = get_settings().superadmin_email.strip().lower()
    db.add(Usuario(
        email=configured_email,
        password_hash=None,
        rol="admin",
        activo=True,
    ))
    db.commit()
    guard = require_roles("superadmin")

    with pytest.raises(HTTPException) as error:
        guard(
            claims={"sub": configured_email, "rol": "superadmin"},
            db=db,
        )
    assert error.value.status_code == 401

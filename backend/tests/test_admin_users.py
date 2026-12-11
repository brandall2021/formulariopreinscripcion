import logging
import time

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.auth.models import Usuario
from app.infra.config import get_settings
from app.infra.db import get_db
from app.main import app


def _token(email: str, rol: str) -> str:
    return jwt.encode(
        {"sub": email, "rol": rol, "exp": int(time.time()) + 3600},
        get_settings().secret_key,
        algorithm="HS256",
    )


def _headers(email: str = "admin@face.unt.edu.ar", rol: str = "admin") -> dict[str, str]:
    return {"Authorization": f"Bearer {_token(email, rol)}"}


@pytest.fixture
async def client(db):
    db.add(Usuario(
        email="admin@face.unt.edu.ar",
        password_hash=None,
        rol="admin",
        activo=True,
    ))
    db.commit()

    async def _get_db():
        yield db

    app.dependency_overrides[get_db] = _get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as http:
        yield http
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_solo_admin_puede_listar_y_crear_usuarios(client):
    assert (await client.get("/admin/usuarios")).status_code == 401
    assert (await client.get(
        "/admin/usuarios", headers=_headers(rol="auditor")
    )).status_code == 403

    listado = await client.get("/admin/usuarios", headers=_headers())
    assert listado.status_code == 200
    assert [user["email"] for user in listado.json()] == ["admin@face.unt.edu.ar"]

    creado = await client.post(
        "/admin/usuarios",
        json={"email": "persona@gmail.com", "rol": "auditor"},
        headers=_headers(),
    )
    assert creado.status_code == 201


@pytest.mark.asyncio
async def test_crear_usuario_normaliza_email_y_rechaza_duplicado(client, db):
    payload = {"email": "  Persona@Gmail.COM ", "rol": "auditor"}
    creado = await client.post("/admin/usuarios", json=payload, headers=_headers())

    assert creado.status_code == 201
    assert creado.json() == {
        "id": creado.json()["id"],
        "email": "persona@gmail.com",
        "rol": "auditor",
        "activo": True,
    }
    usuario = db.query(Usuario).filter_by(email="persona@gmail.com").one()
    assert usuario.password_hash is None

    duplicado = await client.post("/admin/usuarios", json=payload, headers=_headers())
    assert duplicado.status_code == 409


@pytest.mark.asyncio
async def test_crear_usuario_rechaza_rol_desconocido(client):
    response = await client.post(
        "/admin/usuarios",
        json={"email": "persona@gmail.com", "rol": "alumno"},
        headers=_headers(),
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_admin_no_puede_crear_usuario_superadmin(client):
    response = await client.post(
        "/admin/usuarios",
        json={"email": "nuevo-super@face.unt.edu.ar", "rol": "superadmin"},
        headers=_headers(),
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_superadmin_hereda_acceso_a_gestion_de_usuarios(client, db, monkeypatch):
    monkeypatch.setattr(get_settings(), "superadmin_email",
                        "cpereyra@face.unt.edu.ar", raising=False)
    db.add(Usuario(email="cpereyra@face.unt.edu.ar", password_hash=None,
                   rol="superadmin", activo=True))
    db.commit()

    response = await client.get(
        "/admin/usuarios",
        headers=_headers("cpereyra@face.unt.edu.ar", "superadmin"),
    )

    assert response.status_code == 200
    assert any(user["rol"] == "superadmin" for user in response.json())


@pytest.mark.asyncio
async def test_admin_no_puede_desactivar_superadmin_configurado(
    client, db, monkeypatch
):
    monkeypatch.setattr(get_settings(), "superadmin_email",
                        "cpereyra@face.unt.edu.ar", raising=False)
    superadmin = Usuario(email="cpereyra@face.unt.edu.ar", password_hash=None,
                         rol="superadmin", activo=True)
    db.add(superadmin)
    db.commit()

    response = await client.post(
        f"/admin/usuarios/{superadmin.id}/desactivar",
        headers=_headers(),
    )

    assert response.status_code == 409
    db.refresh(superadmin)
    assert superadmin.activo is True


@pytest.mark.asyncio
async def test_admin_activa_y_desactiva_otro_usuario(client, db):
    usuario = Usuario(
        email="auditora@gmail.com", password_hash=None, rol="auditor", activo=True
    )
    db.add(usuario)
    db.commit()

    desactivado = await client.post(
        f"/admin/usuarios/{usuario.id}/desactivar", headers=_headers()
    )
    assert desactivado.status_code == 200
    assert desactivado.json()["activo"] is False

    activado = await client.post(
        f"/admin/usuarios/{usuario.id}/activar", headers=_headers()
    )
    assert activado.status_code == 200
    assert activado.json()["activo"] is True


@pytest.mark.asyncio
async def test_admin_no_puede_desactivarse_a_si_mismo(client, db):
    admin = db.query(Usuario).filter_by(email="admin@face.unt.edu.ar").one()

    response = await client.post(
        f"/admin/usuarios/{admin.id}/desactivar", headers=_headers(admin.email)
    )

    assert response.status_code == 409
    db.refresh(admin)
    assert admin.activo is True


@pytest.mark.asyncio
async def test_usuario_inexistente_devuelve_404(client):
    for accion in ("activar", "desactivar"):
        response = await client.post(
            f"/admin/usuarios/999999/{accion}", headers=_headers()
        )
        assert response.status_code == 404
        assert response.json() == {"detail": "usuario no encontrado"}


@pytest.mark.asyncio
async def test_operaciones_registran_actor_y_usuario_sin_secretos(client, caplog):
    caplog.set_level(logging.INFO, logger="app.auth.users")
    creado = await client.post(
        "/admin/usuarios",
        json={"email": "logs@gmail.com", "rol": "auditor"},
        headers=_headers(),
    )
    await client.post(
        f"/admin/usuarios/{creado.json()['id']}/desactivar", headers=_headers()
    )

    texto = caplog.text
    assert "admin@face.unt.edu.ar" in texto
    assert "logs@gmail.com" in texto
    assert "crear" in texto
    assert "desactivar" in texto
    assert "Bearer " not in texto
    assert "password" not in texto.lower()

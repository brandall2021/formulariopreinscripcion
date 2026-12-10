from argparse import Namespace

import pytest
from httpx import ASGITransport, AsyncClient

from app.auth import cli
from app.auth.models import Usuario
from app.catalogos.seed import seed_usuarios
from app.infra.db import get_db
from app.main import app


@pytest.fixture
async def client(db):
    async def _get_db():
        yield db

    app.dependency_overrides[get_db] = _get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as http:
        yield http
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_login_admin_por_password_no_existe(client):
    response = await client.post(
        "/auth/admin/login",
        json={"email": "admin@face.unt.edu.ar", "password": "secreta"},
    )

    assert response.status_code == 404


def test_cli_crear_usuario_sin_password(db, monkeypatch):
    monkeypatch.setattr(cli, "SessionLocal", lambda: db)

    cli.cmd_crear(Namespace(
        email="  Persona@Gmail.COM ",
        rol="auditor",
    ))

    usuario = db.query(Usuario).filter_by(email="persona@gmail.com").one()
    assert usuario.rol == "auditor"
    assert usuario.password_hash is None


def test_cli_no_expone_comando_password():
    with pytest.raises(SystemExit):
        cli.build_parser().parse_args([
            "password",
            "--email",
            "persona@gmail.com",
            "--password-stdin",
        ])


def test_cli_reactiva_usuario_google(db, monkeypatch):
    usuario = Usuario(
        email="reactivar@gmail.com",
        password_hash=None,
        rol="auditor",
        activo=False,
    )
    db.add(usuario)
    db.commit()
    monkeypatch.setattr(cli, "SessionLocal", lambda: db)

    cli.cmd_activar(Namespace(email=" REACTIVAR@GMAIL.COM "))

    actualizado = db.query(Usuario).filter_by(email="reactivar@gmail.com").one()
    assert actualizado.activo is True


def test_seed_demo_crea_usuarios_sin_hash(db):
    seed_usuarios(db)

    usuarios = db.query(Usuario).order_by(Usuario.email).all()
    assert [(usuario.email, usuario.rol, usuario.password_hash) for usuario in usuarios] == [
        ("admin@face.unt.edu.ar", "admin", None),
        ("auditor@face.unt.edu.ar", "auditor", None),
    ]

from argparse import Namespace

import pytest
from httpx import ASGITransport, AsyncClient

from app.auth import cli
from app.auth.google import GoogleIdentity
from app.auth.models import Usuario
from app.catalogos.seed import seed_usuarios
from app.auth.service import authenticate_google
from app.infra.config import get_settings
from app.infra.db import get_db
from app.main import app, startup_seed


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


def test_cli_no_puede_desactivar_superadmin_configurado(db, monkeypatch):
    monkeypatch.setattr(cli, "SessionLocal", lambda: db)
    monkeypatch.setattr(
        get_settings(), "superadmin_email", "cpereyra@face.unt.edu.ar"
    )

    with pytest.raises(SystemExit, match="superadmin configurado"):
        cli.cmd_desactivar(Namespace(email=" CPEREYRA@FACE.UNT.EDU.AR "))


def test_startup_bootstrapea_superadmin_sin_seed_demo(db, monkeypatch):
    monkeypatch.setattr("app.main.SessionLocal", lambda: db)
    monkeypatch.setattr("app.main.settings.seed_demo", False)
    monkeypatch.setattr(
        get_settings(), "superadmin_email", "cpereyra@face.unt.edu.ar"
    )

    startup_seed()

    usuario = db.query(Usuario).filter_by(
        email="cpereyra@face.unt.edu.ar"
    ).one()
    assert usuario.rol == "superadmin"
    assert usuario.activo is True


def test_seed_demo_crea_usuarios_sin_hash(db):
    seed_usuarios(db)

    usuarios = db.query(Usuario).order_by(Usuario.email).all()
    assert [(usuario.email, usuario.rol, usuario.password_hash) for usuario in usuarios] == [
        ("admin@face.unt.edu.ar", "admin", None),
        ("auditor@face.unt.edu.ar", "auditor", None),
    ]


def test_bootstrap_crea_y_activa_superadmin_configurado_sin_password(
    db, monkeypatch
):
    from app.catalogos.seed import ensure_superadmin

    monkeypatch.setattr(
        get_settings(), "superadmin_email", " CPereyra@Face.UNT.edu.ar ", raising=False
    )
    usuario = ensure_superadmin(db, get_settings().superadmin_email)

    assert usuario.email == "cpereyra@face.unt.edu.ar"
    assert usuario.rol == "superadmin"
    assert usuario.activo is True
    assert usuario.password_hash is None

    usuario.activo = False
    usuario.rol = "admin"
    db.commit()
    rebootstrap = ensure_superadmin(db, get_settings().superadmin_email)
    assert rebootstrap.activo is True
    assert rebootstrap.rol == "superadmin"


def test_superadmin_email_normaliza_espacios_y_mayusculas(db, monkeypatch):
    monkeypatch.setattr(
        get_settings(), "superadmin_email", " CPereyra@Face.UNT.edu.ar ", raising=False
    )
    monkeypatch.setattr(get_settings(), "google_client_id", "client-id")
    db.add_all([
        Usuario(email="cpereyra@face.unt.edu.ar", password_hash=None,
                rol="superadmin", activo=True),
        Usuario(email="otra@face.unt.edu.ar", password_hash=None,
                rol="admin", activo=True),
    ])
    db.commit()

    def verifier(credential, _client_id):
        return GoogleIdentity(email=credential, email_verified=True)

    super_token = authenticate_google(db, "CPEREYRA@FACE.UNT.EDU.AR", verifier)
    admin_token = authenticate_google(db, "otra@face.unt.edu.ar", verifier)
    import jwt

    super_claim = jwt.decode(
        super_token, get_settings().secret_key, algorithms=["HS256"]
    )
    admin_claim = jwt.decode(
        admin_token, get_settings().secret_key, algorithms=["HS256"]
    )
    assert super_claim["rol"] == "superadmin"
    assert admin_claim["rol"] == "admin"


def test_google_asigna_superadmin_solo_al_email_configurado(db, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_client_id", "client-id")
    monkeypatch.setattr(
        get_settings(), "superadmin_email", "cpereyra@face.unt.edu.ar"
    )
    db.add_all([
        Usuario(email="cpereyra@face.unt.edu.ar", password_hash=None,
                rol="superadmin", activo=True),
        Usuario(email="admin@face.unt.edu.ar", password_hash=None,
                rol="admin", activo=True),
    ])
    db.commit()

    def verifier(credential, _client_id):
        return GoogleIdentity(email=credential, email_verified=True)

    import jwt

    superadmin_token = authenticate_google(
        db, "cpereyra@face.unt.edu.ar", verifier
    )
    admin_token = authenticate_google(db, "admin@face.unt.edu.ar", verifier)
    assert jwt.decode(
        superadmin_token, get_settings().secret_key, algorithms=["HS256"]
    )["rol"] == "superadmin"
    assert jwt.decode(
        admin_token, get_settings().secret_key, algorithms=["HS256"]
    )["rol"] == "admin"


def test_bootstrap_no_crea_superadmin_si_email_vacio(db, monkeypatch):
    from app.catalogos.seed import ensure_superadmin

    monkeypatch.setattr(get_settings(), "superadmin_email", "", raising=False)
    monkeypatch.setattr(get_settings(), "google_client_id", "client-id")

    assert ensure_superadmin(db, "") is None
    assert db.query(Usuario).filter_by(rol="superadmin").count() == 0

    db.add(Usuario(
        email="admin@face.unt.edu.ar",
        password_hash=None,
        rol="admin",
        activo=True,
    ))
    db.commit()

    def verifier(_credential, _client_id):
        return GoogleIdentity(
            email="admin@face.unt.edu.ar", email_verified=True
        )

    token = authenticate_google(db, "credential", verifier)
    import jwt

    claims = jwt.decode(token, get_settings().secret_key, algorithms=["HS256"])
    assert claims["rol"] == "admin"

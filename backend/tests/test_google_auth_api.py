import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.auth.google import GoogleIdentity
from app.auth.models import Usuario
from app.infra.config import get_settings
from app.infra.db import get_db
from app.main import app


@pytest.fixture
async def client(db, monkeypatch):
    async def _get_db():
        yield db

    monkeypatch.setattr(get_settings(), "google_client_id", "cliente-google")
    app.dependency_overrides[get_db] = _get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as http:
        yield http
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_google_login_emite_jwt_face(client, db, monkeypatch):
    db.add(Usuario(email="persona@gmail.com", password_hash=None,
                   rol="admin", activo=True))
    db.commit()
    monkeypatch.setattr(
        "app.auth.service.verify_google_id_token",
        lambda credential, client_id: GoogleIdentity(
            email="persona@gmail.com", email_verified=True
        ),
    )

    response = await client.post("/auth/google", json={"credential": "id-token"})

    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"
    payload = jwt.decode(
        response.json()["access_token"],
        get_settings().secret_key,
        algorithms=["HS256"],
    )
    assert payload["sub"] == "persona@gmail.com"
    assert payload["rol"] == "admin"


@pytest.mark.asyncio
async def test_google_login_oculta_token_invalido(client, monkeypatch):
    def invalido(_credential, _client_id):
        raise ValueError("audiencia incorrecta")

    monkeypatch.setattr("app.auth.service.verify_google_id_token", invalido)

    response = await client.post("/auth/google", json={"credential": "token-malo"})

    assert response.status_code == 401
    assert response.json() == {"detail": "acceso no autorizado"}


@pytest.mark.asyncio
async def test_google_login_oculta_usuario_no_habilitado(client, monkeypatch):
    monkeypatch.setattr(
        "app.auth.service.verify_google_id_token",
        lambda credential, client_id: GoogleIdentity(
            email="desconocido@gmail.com", email_verified=True
        ),
    )

    response = await client.post("/auth/google", json={"credential": "id-token"})

    assert response.status_code == 401
    assert response.json() == {"detail": "acceso no autorizado"}

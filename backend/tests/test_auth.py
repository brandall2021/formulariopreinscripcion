from datetime import datetime, timedelta
import re
import time
import jwt
import pytest
from sqlalchemy.orm import Session
from app.alumnos.models import Alumno
from app.auth.models import OtpCodigo, Usuario
from app.auth.google import GoogleIdentity
from app.auth.service import (
    authenticate_google,
    request_otp,
    verify_otp,
)
from app.infra.config import get_settings

class FakeSender:
    def __init__(self):
        self.mensajes = []
    def send(self, to, subject, body):
        self.mensajes.append((to, subject, body))

CODIGO_FIJO = 123456


def _pedir_otp(db: Session, monkeypatch, email: str):
    monkeypatch.setattr("app.auth.service.secrets.randbelow", lambda n: CODIGO_FIJO)
    sender = FakeSender()
    request_otp(db, email, sender)
    code = re.search(r"\b\d{6}\b", sender.mensajes[0][2]).group(0)
    return sender, code


def test_otp_ciclo_completo(db: Session, monkeypatch):
    sender, code = _pedir_otp(db, monkeypatch, "ana@example.com")
    assert len(sender.mensajes) == 1
    token = verify_otp(db, "ana@example.com", code)
    payload = jwt.decode(token, get_settings().secret_key, algorithms=["HS256"])
    assert payload["sub"] == "ana@example.com"
    assert time.time() < payload["exp"] <= time.time() + 3600 + 5


def test_otp_rechaza_codigo_incorrecto_y_normaliza_email(db: Session, monkeypatch):
    _, code = _pedir_otp(db, monkeypatch, "  Luis@Example.COM  ")
    assert code == f"{CODIGO_FIJO:06d}"
    fila = db.query(OtpCodigo).filter_by(email="luis@example.com").one()
    with pytest.raises(ValueError, match="inválido"):
        verify_otp(db, " LUIS@example.com ", "000000")
    assert fila.intentos == 1


def test_otp_vence_segun_ttl(db: Session, monkeypatch):
    _, code = _pedir_otp(db, monkeypatch, "ttl@example.com")
    fila = db.query(OtpCodigo).filter_by(email="ttl@example.com").one()
    assert 0 < (fila.expira_en - datetime.utcnow()).total_seconds() <= 600
    fila.expira_en = datetime.utcnow() - timedelta(seconds=1)
    db.commit()
    with pytest.raises(ValueError, match="vencido"):
        verify_otp(db, "ttl@example.com", code)


def test_otp_agota_intentos(db: Session, monkeypatch):
    _, code = _pedir_otp(db, monkeypatch, "intentos@example.com")
    assert code == f"{CODIGO_FIJO:06d}"
    for _ in range(5):
        with pytest.raises(ValueError, match="inválido"):
            verify_otp(db, "intentos@example.com", "000000")
    with pytest.raises(ValueError, match="inválido o vencido"):
        verify_otp(db, "intentos@example.com", code)


def test_otp_no_reutilizable(db: Session, monkeypatch):
    _, code = _pedir_otp(db, monkeypatch, "reuso@example.com")
    verify_otp(db, "reuso@example.com", code)
    with pytest.raises(ValueError, match="inválido o vencido"):
        verify_otp(db, "reuso@example.com", code)


def test_request_otp_no_envia_a_alumno_inactivo(db: Session, monkeypatch):
    db.add(Alumno(
        apellido="Baja",
        nombres="Ana",
        dni="30111222",
        email="inactiva@example.com",
        activo=False,
    ))
    db.commit()
    sender = FakeSender()

    request_otp(db, " INACTIVA@example.com ", sender)

    assert sender.mensajes == []
    assert db.query(OtpCodigo).filter_by(email="inactiva@example.com").count() == 0


def test_verify_otp_rechaza_alumno_desactivado_aunque_codigo_valido(
    db: Session, monkeypatch
):
    alumno = Alumno(
        apellido="Baja",
        nombres="Luis",
        dni="30999888",
        email="baja@example.com",
        activo=True,
    )
    db.add(alumno)
    db.commit()
    _, code = _pedir_otp(db, monkeypatch, alumno.email)
    alumno.activo = False
    db.commit()

    with pytest.raises(ValueError, match="acceso no autorizado"):
        verify_otp(db, alumno.email, code)


def test_google_auth_emite_jwt_para_usuario_habilitado(db: Session, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_client_id", "cliente-google")
    db.add(Usuario(email="persona@gmail.com", password_hash=None,
                   rol="auditor", activo=True))
    db.commit()

    def verifier(credential: str, client_id: str) -> GoogleIdentity:
        assert credential == "id-token"
        assert client_id == "cliente-google"
        return GoogleIdentity(email=" PERSONA@GMAIL.COM ", email_verified=True)

    token = authenticate_google(db, "id-token", verifier)
    payload = jwt.decode(token, get_settings().secret_key, algorithms=["HS256"])
    assert payload["sub"] == "persona@gmail.com"
    assert payload["rol"] == "auditor"


def test_google_auth_rechaza_email_no_verificado(db: Session, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_client_id", "cliente-google")

    def verifier(_credential: str, _client_id: str) -> GoogleIdentity:
        return GoogleIdentity(email="persona@gmail.com", email_verified=False)

    with pytest.raises(ValueError, match="acceso no autorizado"):
        authenticate_google(db, "id-token", verifier)


def test_google_auth_rechaza_usuario_inexistente_e_inactivo(db: Session, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_client_id", "cliente-google")

    def verifier(credential: str, _client_id: str) -> GoogleIdentity:
        return GoogleIdentity(email=f"{credential}@gmail.com", email_verified=True)

    db.add(Usuario(email="inactivo@gmail.com", password_hash=None,
                   rol="admin", activo=False))
    db.commit()

    for credential in ("inexistente", "inactivo"):
        with pytest.raises(ValueError, match="acceso no autorizado"):
            authenticate_google(db, credential, verifier)


def test_google_auth_rechaza_audiencia_incorrecta(db: Session, monkeypatch):
    monkeypatch.setattr(get_settings(), "google_client_id", "cliente-google")

    def verifier(_credential: str, _client_id: str) -> GoogleIdentity:
        raise ValueError("audiencia incorrecta")

    with pytest.raises(ValueError, match="acceso no autorizado"):
        authenticate_google(db, "id-token", verifier)

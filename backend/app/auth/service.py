import hashlib
import hmac
import secrets
import time
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
import jwt
from app.alumnos.models import Alumno
from app.auth.google import GoogleIdentity, verify_google_id_token
from app.auth.models import OtpCodigo, Usuario
from app.infra.config import get_settings

OTP_SESSION_TTL_SECONDS = 3600
ADMIN_TOKEN_TTL_SECONDS = 8 * 3600

def _hash(code: str) -> str:
    return hashlib.sha256(f"{get_settings().secret_key}:{code}".encode()).hexdigest()

def request_otp(db: Session, email: str, sender) -> None:
    email = email.strip().lower()
    alumno = db.query(Alumno).filter_by(email=email).first()
    if alumno is not None and not alumno.activo:
        return
    code = f"{secrets.randbelow(1000000):06d}"
    s = get_settings()
    db.add(OtpCodigo(email=email, hash_codigo=_hash(code),
                     expira_en=datetime.utcnow() + timedelta(seconds=s.otp_ttl_seconds)))
    db.commit()
    sender.send(email, "Código de verificación FACE",
                f"Su código de verificación es {code}. Vence en {s.otp_ttl_seconds} segundos.")

def verify_otp(db: Session, email: str, code: str) -> str:
    email = email.strip().lower()
    alumno = db.query(Alumno).filter_by(email=email).first()
    if alumno is not None and not alumno.activo:
        raise ValueError("acceso no autorizado")
    row = db.query(OtpCodigo).filter_by(email=email).order_by(OtpCodigo.id.desc()).first()
    if row is None or row.usado_en or row.expira_en < datetime.utcnow() \
            or row.intentos >= get_settings().otp_max_intentos:
        raise ValueError("código inválido o vencido")
    if not hmac.compare_digest(row.hash_codigo, _hash(code)):
        row.intentos += 1
        db.commit()
        raise ValueError("código inválido")
    row.usado_en = datetime.utcnow()
    db.commit()
    s = get_settings()
    exp = int(time.time()) + OTP_SESSION_TTL_SECONDS
    return jwt.encode({"sub": email, "exp": exp}, s.secret_key, algorithm="HS256")

def _issue_admin_token(email: str, rol: str) -> str:
    s = get_settings()
    exp = int(time.time()) + ADMIN_TOKEN_TTL_SECONDS
    return jwt.encode({"sub": email, "rol": rol, "exp": exp},
                      s.secret_key, algorithm="HS256")


def authenticate_google(db: Session, credential: str, verifier=None) -> str:
    settings = get_settings()
    if not settings.google_client_id:
        raise ValueError("acceso no autorizado")
    verifier = verifier or verify_google_id_token
    try:
        identity: GoogleIdentity = verifier(credential, settings.google_client_id)
    except Exception as exc:
        raise ValueError("acceso no autorizado") from exc
    if not identity.email_verified:
        raise ValueError("acceso no autorizado")
    email = identity.email.strip().lower()
    user = db.query(Usuario).filter_by(email=email, activo=True).first()
    if user is None:
        raise ValueError("acceso no autorizado")
    configured_superadmin = settings.superadmin_email.strip().lower()
    if configured_superadmin and email == configured_superadmin:
        return _issue_admin_token(email, "superadmin")
    if user.rol not in ("admin", "auditor"):
        raise ValueError("acceso no autorizado")
    return _issue_admin_token(email, user.rol)

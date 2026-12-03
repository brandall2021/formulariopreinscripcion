from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
import jwt
from app.auth.models import Usuario
from app.infra.config import get_settings
from app.infra.db import get_db

bearer = HTTPBearer(auto_error=False)


def get_current_claims(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    if creds is None:
        raise HTTPException(401, "autenticación requerida")
    try:
        return jwt.decode(creds.credentials, get_settings().secret_key, algorithms=["HS256"])
    except Exception as exc:
        raise HTTPException(401, "token inválido") from exc


def require_roles(*roles: str):
    def dep(
        claims: dict = Depends(get_current_claims),
        db: Session = Depends(get_db),
    ) -> dict:
        rol = claims.get("rol")
        # OTP session tokens have no rol; treat them as alumno.
        if rol is None:
            rol = "alumno"
        if roles and rol not in roles:
            raise HTTPException(403, "rol no autorizado")
        if rol in ("admin", "auditor"):
            email = str(claims.get("sub", "")).strip().lower()
            user = db.query(Usuario).filter_by(email=email, activo=True).first()
            if user is None or user.rol != rol:
                raise HTTPException(401, "usuario inactivo o no autorizado")
        claims["rol"] = rol
        return claims
    return dep

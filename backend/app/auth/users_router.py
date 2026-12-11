import logging
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator
from sqlalchemy.orm import Session

from app.auth.deps import get_current_claims, require_roles
from app.auth.models import Usuario
from app.infra.config import get_settings
from app.infra.db import get_db


logger = logging.getLogger("app.auth.users")
router = APIRouter(
    prefix="/admin/usuarios",
    tags=["admin"],
    dependencies=[Depends(require_roles("admin"))],
)


class UsuarioCreate(BaseModel):
    email: EmailStr
    rol: Literal["admin", "auditor"]

    @field_validator("email", mode="before")
    @classmethod
    def normalizar_email(cls, value):
        return value.strip().lower() if isinstance(value, str) else value


class UsuarioOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    rol: str
    activo: bool


def _usuario_out(usuario: Usuario) -> UsuarioOut:
    return UsuarioOut(
        id=usuario.id,
        email=usuario.email,
        rol=usuario.rol,
        activo=usuario.activo,
    )


def _buscar_usuario(db: Session, usuario_id: int) -> Usuario:
    usuario = db.get(Usuario, usuario_id)
    if usuario is None:
        raise HTTPException(404, "usuario no encontrado")
    return usuario


@router.get("", response_model=list[UsuarioOut])
def listar_usuarios(db: Session = Depends(get_db)):
    usuarios = db.query(Usuario).order_by(Usuario.email).all()
    return [_usuario_out(usuario) for usuario in usuarios]


@router.post("", response_model=UsuarioOut, status_code=status.HTTP_201_CREATED)
def crear_usuario(
    data: UsuarioCreate,
    db: Session = Depends(get_db),
    claims: dict = Depends(get_current_claims),
):
    email = str(data.email)
    if db.query(Usuario).filter_by(email=email).first() is not None:
        raise HTTPException(409, "el usuario ya existe")
    usuario = Usuario(
        email=email,
        password_hash=None,
        rol=data.rol,
        activo=True,
    )
    db.add(usuario)
    db.commit()
    db.refresh(usuario)
    logger.info(
        "usuario crear actor=%s objetivo_id=%s objetivo_email=%s rol=%s",
        claims.get("sub"), usuario.id, usuario.email, usuario.rol,
    )
    return _usuario_out(usuario)


@router.post("/{usuario_id}/activar", response_model=UsuarioOut)
def activar_usuario(
    usuario_id: int,
    db: Session = Depends(get_db),
    claims: dict = Depends(get_current_claims),
):
    usuario = _buscar_usuario(db, usuario_id)
    usuario.activo = True
    db.commit()
    logger.info(
        "usuario activar actor=%s objetivo_id=%s objetivo_email=%s",
        claims.get("sub"), usuario.id, usuario.email,
    )
    return _usuario_out(usuario)


@router.post("/{usuario_id}/desactivar", response_model=UsuarioOut)
def desactivar_usuario(
    usuario_id: int,
    db: Session = Depends(get_db),
    claims: dict = Depends(get_current_claims),
):
    usuario = _buscar_usuario(db, usuario_id)
    configured_superadmin = get_settings().superadmin_email.strip().lower()
    if configured_superadmin and usuario.email.strip().lower() == configured_superadmin:
        raise HTTPException(409, "no puede desactivar el superadmin configurado")
    actor = str(claims.get("sub", "")).strip().lower()
    if usuario.email == actor:
        raise HTTPException(409, "no puede desactivar su propia cuenta")
    usuario.activo = False
    db.commit()
    logger.info(
        "usuario desactivar actor=%s objetivo_id=%s objetivo_email=%s",
        claims.get("sub"), usuario.id, usuario.email,
    )
    return _usuario_out(usuario)

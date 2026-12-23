import math
from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.admin_ops.models import AuditoriaOperacion, TransferenciaBloque
from app.admin_ops.schemas import (
    AuditoriaOperacionOut,
    TransferenciaBloqueIn,
    TransferenciaBloqueOut,
)
from app.admin_ops.service import transferir_bloque
from app.alumnos.models import Alumno
from app.auth.deps import require_roles
from app.auth.models import Usuario
from app.catalogos.academic_models import Bloque
from app.catalogos.academic_service import OCCUPIED_STATES
from app.infra.db import get_db
from app.solicitudes.models import Solicitud


class SolicitudOperacionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    numero: str | None
    estado: str
    convocatoria_id: int
    carrera_id: int
    bloque_id: int | None
    created_at: datetime


class AlumnoOperacionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    apellido: str
    nombres: str
    dni: str
    email: str
    activo: bool
    solicitud: SolicitudOperacionOut


class PaginatedAlumnosOut(BaseModel):
    items: list[AlumnoOperacionOut]
    page: int
    page_size: int
    total: int
    pages: int


class AuditoriaPageOut(BaseModel):
    items: list[AuditoriaOperacionOut]
    page: int
    page_size: int
    total: int
    pages: int


class AlumnoBloqueOut(BaseModel):
    solicitud_id: int
    alumno_id: int
    apellido: str
    nombres: str
    dni: str
    email: str
    estado: str


router = APIRouter(prefix="/admin", tags=["admin-operaciones"])


def _fecha_desde(valor: date | None) -> datetime | None:
    return datetime.combine(valor, time.min) if valor else None


def _fecha_hasta(valor: date | None) -> datetime | None:
    return datetime.combine(valor, time.max) if valor else None


@router.get(
    "/operaciones/alumnos",
    response_model=PaginatedAlumnosOut,
    dependencies=[Depends(require_roles("admin", "auditor"))],
)
def listar_alumnos(
    q: str | None = None,
    convocatoria_id: int | None = None,
    carrera_id: int | None = None,
    bloque_id: int | None = None,
    estado: str | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if desde and hasta and desde > hasta:
        raise HTTPException(422, "La fecha desde debe ser anterior o igual a la fecha hasta.")
    consulta = (
        db.query(Alumno, Solicitud)
        .join(Solicitud, Solicitud.alumno_id == Alumno.id)
    )
    if q and q.strip():
        patron = f"%{q.strip()}%"
        consulta = consulta.filter(or_(
            Alumno.apellido.ilike(patron),
            Alumno.nombres.ilike(patron),
            Alumno.email.ilike(patron),
            Alumno.dni.ilike(patron),
            Solicitud.numero.ilike(patron),
        ))
    if convocatoria_id is not None:
        consulta = consulta.filter(Solicitud.convocatoria_id == convocatoria_id)
    if carrera_id is not None:
        consulta = consulta.filter(Solicitud.carrera_id == carrera_id)
    if bloque_id is not None:
        consulta = consulta.filter(Solicitud.bloque_id == bloque_id)
    if estado:
        consulta = consulta.filter(Solicitud.estado == estado)
    if desde:
        consulta = consulta.filter(Solicitud.created_at >= _fecha_desde(desde))
    if hasta:
        consulta = consulta.filter(Solicitud.created_at <= _fecha_hasta(hasta))
    total = consulta.count()
    filas = (consulta.order_by(
        Alumno.apellido.asc(), Alumno.nombres.asc(), Alumno.id.asc(),
        Solicitud.id.asc(),
    ).offset((page - 1) * page_size).limit(page_size).all())
    return {
        "items": [
            {"id": alumno.id, "apellido": alumno.apellido, "nombres": alumno.nombres,
             "dni": alumno.dni, "email": alumno.email, "activo": alumno.activo,
             "solicitud": solicitud}
            for alumno, solicitud in filas
        ],
        "page": page,
        "page_size": page_size,
        "total": total,
        "pages": math.ceil(total / page_size) if total else 0,
    }


@router.post(
    "/operaciones/solicitudes/{solicitud_id}/bloque",
    response_model=TransferenciaBloqueOut,
)
def cambiar_bloque(
    solicitud_id: int,
    data: TransferenciaBloqueIn,
    claims: dict = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    usuario = db.query(Usuario).filter_by(
        email=str(claims.get("sub", "")).strip().lower(), activo=True
    ).first()
    if usuario is None:
        raise HTTPException(401, "usuario inactivo o no autorizado")
    try:
        solicitud = transferir_bloque(
            db, solicitud_id, data.bloque_nuevo_id, data.motivo, usuario.id
        )
    except ValueError as exc:
        mensaje = str(exc)
        status = 404 if "no encontrada" in mensaje or "no encontrado" in mensaje else 409
        raise HTTPException(status, mensaje) from exc
    transferencia = (db.query(TransferenciaBloque)
                     .filter_by(solicitud_id=solicitud.id)
                     .order_by(TransferenciaBloque.created_at.desc(),
                               TransferenciaBloque.id.desc()).first())
    return transferencia


@router.get(
    "/bloques/{bloque_id}/alumnos",
    response_model=list[AlumnoBloqueOut],
    dependencies=[Depends(require_roles("admin", "auditor"))],
)
def alumnos_de_bloque(bloque_id: int, db: Session = Depends(get_db)):
    if db.get(Bloque, bloque_id) is None:
        raise HTTPException(404, "bloque no encontrado")
    filas = (db.query(Solicitud, Alumno)
             .join(Alumno, Alumno.id == Solicitud.alumno_id)
             .filter(Solicitud.bloque_id == bloque_id,
                     Solicitud.estado.in_(OCCUPIED_STATES))
             .order_by(Alumno.apellido.asc(), Alumno.nombres.asc(),
                       Alumno.id.asc(), Solicitud.id.asc()).all())
    return [
        {"solicitud_id": solicitud.id, "alumno_id": alumno.id,
         "apellido": alumno.apellido, "nombres": alumno.nombres,
         "dni": alumno.dni, "email": alumno.email, "estado": solicitud.estado}
        for solicitud, alumno in filas
    ]


@router.get(
    "/operaciones/auditoria",
    response_model=AuditoriaPageOut,
    dependencies=[Depends(require_roles("admin", "auditor"))],
)
def listar_auditoria(
    entidad: str | None = None,
    accion: str | None = None,
    actor_usuario_id: int | None = None,
    actor: int | None = Query(None, alias="actor"),
    desde: date | None = None,
    hasta: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
):
    if desde and hasta and desde > hasta:
        raise HTTPException(422, "La fecha desde debe ser anterior o igual a la fecha hasta.")
    consulta = db.query(AuditoriaOperacion)
    if entidad:
        consulta = consulta.filter(AuditoriaOperacion.entidad == entidad)
    if accion:
        consulta = consulta.filter(AuditoriaOperacion.accion == accion)
    actor_id = actor_usuario_id if actor_usuario_id is not None else actor
    if actor_id is not None:
        consulta = consulta.filter(AuditoriaOperacion.actor_usuario_id == actor_id)
    if desde:
        consulta = consulta.filter(AuditoriaOperacion.created_at >= _fecha_desde(desde))
    if hasta:
        consulta = consulta.filter(AuditoriaOperacion.created_at <= _fecha_hasta(hasta))
    total = consulta.count()
    items = (consulta.order_by(AuditoriaOperacion.created_at.desc(),
                               AuditoriaOperacion.id.desc())
             .offset((page - 1) * page_size).limit(page_size).all())
    return {
        "items": items, "page": page, "page_size": page_size,
        "total": total, "pages": math.ceil(total / page_size) if total else 0,
    }

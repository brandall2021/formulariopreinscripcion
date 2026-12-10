from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.alumnos.purge_models import PurgaAlumno
from app.alumnos.purge_service import (
    PENDIENTE,
    PROCESANDO,
    REINTENTABLE,
    solicitar_purga,
)
from app.auth.deps import require_roles
from app.infra.db import get_db
from worker.tasks import purgar_alumno


router = APIRouter(
    prefix="/admin/alumnos",
    tags=["admin-purga-alumnos"],
    dependencies=[Depends(require_roles("superadmin"))],
)


class PurgaRequest(BaseModel):
    confirmacion_dni: str = Field(min_length=1, max_length=30)


class PurgaAccepted(BaseModel):
    operacion_id: UUID
    estado: str


class PurgaStatus(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    operacion_id: UUID
    estado: str
    intentos: int
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None


def _accepted(operacion: PurgaAlumno) -> PurgaAccepted:
    return PurgaAccepted(operacion_id=operacion.id, estado=operacion.estado)


def _queue(operacion: PurgaAlumno, db: Session) -> PurgaAccepted:
    try:
        purgar_alumno.delay(str(operacion.id))
    except Exception:
        db.rollback()
        db.execute(
            update(PurgaAlumno)
            .where(
                PurgaAlumno.id == operacion.id,
                PurgaAlumno.estado == PENDIENTE,
            )
            .values(
                estado=REINTENTABLE,
                ultimo_error_code="BROKER_ERROR",
                updated_at=datetime.utcnow(),
            )
        )
        db.commit()
        db.refresh(operacion)
    return _accepted(operacion)


@router.post(
    "/{alumno_id}/eliminacion",
    response_model=PurgaAccepted,
    status_code=status.HTTP_202_ACCEPTED,
)
def crear_purga(
    alumno_id: int,
    data: PurgaRequest,
    db: Session = Depends(get_db),
    claims: dict = Depends(require_roles("superadmin")),
):
    try:
        operacion = solicitar_purga(
            db,
            alumno_id,
            data.confirmacion_dni,
            str(claims.get("sub", "")),
        )
    except ValueError as exc:
        code = 404 if str(exc) == "alumno no encontrado" else 409
        raise HTTPException(code, str(exc)) from exc
    return _queue(operacion, db)


@router.get(
    "/{alumno_id}/eliminacion-activa",
    response_model=PurgaAccepted,
)
def purga_activa(
    alumno_id: int,
    db: Session = Depends(get_db),
):
    operacion = db.execute(
        select(PurgaAlumno)
        .where(
            PurgaAlumno.alumno_id == alumno_id,
            PurgaAlumno.estado.in_((PENDIENTE, PROCESANDO, REINTENTABLE)),
        )
        .order_by(PurgaAlumno.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()
    if operacion is None:
        raise HTTPException(404, "no hay una purga activa para el alumno")
    return _accepted(operacion)


@router.get(
    "/eliminaciones/{operacion_id}",
    response_model=PurgaStatus,
)
def estado_purga(
    operacion_id: UUID,
    db: Session = Depends(get_db),
):
    operacion = db.get(PurgaAlumno, operacion_id)
    if operacion is None:
        raise HTTPException(404, "operación de purga no encontrada")
    return PurgaStatus(
        operacion_id=operacion.id,
        estado=operacion.estado,
        intentos=operacion.intentos,
        created_at=operacion.created_at,
        updated_at=operacion.updated_at,
        completed_at=operacion.completed_at,
    )


@router.post(
    "/eliminaciones/{operacion_id}/reintentar",
    response_model=PurgaAccepted,
    status_code=status.HTTP_202_ACCEPTED,
)
def reintentar_purga(
    operacion_id: UUID,
    db: Session = Depends(get_db),
):
    operacion = db.get(PurgaAlumno, operacion_id)
    if operacion is None:
        raise HTTPException(404, "operación de purga no encontrada")
    actualizacion = db.execute(
        update(PurgaAlumno)
        .where(
            PurgaAlumno.id == operacion_id,
            PurgaAlumno.estado == REINTENTABLE,
        )
        .values(
            estado=PENDIENTE,
            ultimo_error_code=None,
            updated_at=datetime.utcnow(),
        )
    )
    db.commit()
    if actualizacion.rowcount != 1:
        raise HTTPException(409, "la operación no está disponible para reintento")
    db.refresh(operacion)
    return _queue(operacion, db)

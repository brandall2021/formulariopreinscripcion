from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.admin_ops.models import AuditoriaOperacion, TransferenciaBloque
from app.catalogos.academic_models import Bloque, BloqueCupoIncremento
from app.solicitudes.models import Solicitud
from app.solicitudes.state import ALLOWED_TRANSITIONS


OCCUPIED_STATES = frozenset(
    state for state in ALLOWED_TRANSITIONS
    if state not in {"BORRADOR", "RECHAZADA"}
)


def _available_capacity(db: Session, block: Bloque) -> int:
    additions = db.scalar(
        select(func.coalesce(func.sum(BloqueCupoIncremento.cantidad), 0)).where(
            BloqueCupoIncremento.bloque_id == block.id
        )
    )
    occupied = db.scalar(
        select(func.count(Solicitud.id)).where(
            Solicitud.bloque_id == block.id,
            Solicitud.estado.in_(OCCUPIED_STATES),
        )
    )
    return block.cupo_inicial + int(additions or 0) - int(occupied or 0)


def transferir_bloque(
    db: Session,
    solicitud_id: int,
    bloque_nuevo_id: int,
    motivo: str,
    actor_usuario_id: int,
) -> Solicitud:
    if not motivo or not motivo.strip():
        raise ValueError("el motivo es obligatorio")

    solicitud = db.execute(
        select(Solicitud).where(Solicitud.id == solicitud_id).with_for_update()
    ).scalar_one_or_none()
    if solicitud is None:
        raise ValueError("solicitud no encontrada")
    if solicitud.estado == "RECHAZADA":
        raise ValueError("la solicitud rechazada no puede transferirse")
    if solicitud.estado != "BORRADOR" and solicitud.estado not in OCCUPIED_STATES:
        raise ValueError("el estado de la solicitud no permite transferirla")
    if solicitud.bloque_id == bloque_nuevo_id:
        raise ValueError("el bloque nuevo debe ser diferente")

    bloque = db.execute(
        select(Bloque).where(Bloque.id == bloque_nuevo_id).with_for_update()
    ).scalar_one_or_none()
    if bloque is None:
        raise ValueError("bloque no encontrado")
    if not bloque.activo:
        raise ValueError("el bloque no está activo")
    if (
        bloque.convocatoria_id != solicitud.convocatoria_id
        or bloque.carrera_id != solicitud.carrera_id
    ):
        raise ValueError("el bloque debe pertenecer a la misma convocatoria y carrera")
    if _available_capacity(db, bloque) <= 0:
        raise ValueError("el bloque no tiene cupo disponible")

    anterior = solicitud.bloque_id
    solicitud.bloque_id = bloque.id
    transferencia = TransferenciaBloque(
        solicitud_id=solicitud.id,
        bloque_anterior_id=anterior,
        bloque_nuevo_id=bloque.id,
        motivo=motivo.strip(),
        actor_usuario_id=actor_usuario_id,
    )
    auditoria = AuditoriaOperacion(
        entidad="solicitud",
        entidad_id=solicitud.id,
        accion="TRANSFERENCIA_BLOQUE",
        actor_usuario_id=actor_usuario_id,
        motivo=motivo.strip(),
        valor_anterior=str(anterior) if anterior is not None else None,
        valor_nuevo=str(bloque.id),
    )
    db.add_all([transferencia, auditoria])
    db.commit()
    db.refresh(solicitud)
    return solicitud

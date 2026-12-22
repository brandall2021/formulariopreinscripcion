from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.catalogos.academic_models import Bloque, BloqueCupoIncremento
from app.catalogos.models import Convocatoria
from app.solicitudes.models import Solicitud


def get_active_convocatoria(db: Session) -> Convocatoria | None:
    return db.execute(
        select(Convocatoria)
        .where(Convocatoria.activa.is_(True))
        .order_by(Convocatoria.id.desc())
    ).scalars().first()


def activate_convocatoria(db: Session, convocatoria_id: int) -> Convocatoria:
    target = db.execute(
        select(Convocatoria).where(Convocatoria.id == convocatoria_id).with_for_update()
    ).scalar_one_or_none()
    if target is None:
        raise ValueError("convocatoria no encontrada")
    db.execute(
        select(Convocatoria).where(Convocatoria.activa.is_(True)).with_for_update()
    ).scalars().all()
    db.query(Convocatoria).filter(Convocatoria.activa.is_(True)).update(
        {Convocatoria.activa: False}, synchronize_session="fetch"
    )
    target.activa = True
    db.commit()
    db.refresh(target)
    return target


def _block_or_raise(db: Session, bloque_id: int) -> Bloque:
    block = db.get(Bloque, bloque_id)
    if block is None:
        raise ValueError("bloque no encontrado")
    return block


def effective_capacity(db: Session, bloque_id: int) -> int:
    block = _block_or_raise(db, bloque_id)
    additions = db.query(func.coalesce(func.sum(BloqueCupoIncremento.cantidad), 0)).filter(
        BloqueCupoIncremento.bloque_id == bloque_id
    ).scalar()
    return block.cupo_inicial + int(additions or 0)


def available_capacity(db: Session, bloque_id: int) -> int:
    _block_or_raise(db, bloque_id)
    confirmed = db.query(func.count(Solicitud.id)).filter(
        Solicitud.bloque_id == bloque_id,
        Solicitud.estado.notin_(("BORRADOR", "RECHAZADA")),
    ).scalar()
    return effective_capacity(db, bloque_id) - int(confirmed or 0)


def add_quota(
    db: Session,
    bloque_id: int,
    cantidad: int,
    fecha: date,
    actor_usuario_id: int,
    idempotency_key: str,
) -> BloqueCupoIncremento:
    _block_or_raise(db, bloque_id)
    if cantidad <= 0:
        raise ValueError("cantidad debe ser positiva")
    existing = db.query(BloqueCupoIncremento).filter_by(
        bloque_id=bloque_id, idempotency_key=idempotency_key
    ).first()
    if existing is not None:
        return existing
    item = BloqueCupoIncremento(
        bloque_id=bloque_id,
        cantidad=cantidad,
        fecha=fecha,
        actor_usuario_id=actor_usuario_id,
        idempotency_key=idempotency_key,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def list_available_blocks(
    db: Session, convocatoria_id: int, carrera_id: int
) -> list[Bloque]:
    return list(db.execute(
        select(Bloque)
        .join(Convocatoria, Convocatoria.id == Bloque.convocatoria_id)
        .where(
            Bloque.convocatoria_id == convocatoria_id,
            Bloque.carrera_id == carrera_id,
            Bloque.activo.is_(True),
            Convocatoria.activa.is_(True),
        )
        .order_by(Bloque.id)
    ).scalars().all())

from datetime import date

from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.catalogos.academic_models import Bloque, BloqueCupoIncremento
from app.admin_ops.audit import registrar_auditoria, snapshot
from app.catalogos.models import Convocatoria
from app.solicitudes.models import Solicitud
from app.solicitudes.state import ALLOWED_TRANSITIONS


OCCUPIED_STATES = frozenset({
    "RECIBIDA", "EN_VALIDACION", "EN_AUDITORIA", "OBSERVADA",
    "PENDIENTE_ALUMNO", "REENVIADA", "EN_REAUDITORIA",
    "DOCUMENTACION_APROBADA", "FINALIZADA",
})
_OCCUPIED_STATES = OCCUPIED_STATES


def convocatoria_abierta(convocatoria: Convocatoria, hoy: date | None = None) -> bool:
    """Return false for malformed legacy dates instead of leaking them publicly."""
    hoy = hoy or date.today()
    try:
        apertura = _as_date(convocatoria.fecha_apertura)
        cierre = _as_date(convocatoria.fecha_cierre)
    except (TypeError, ValueError):
        return False
    return (apertura is None or apertura <= hoy) and (cierre is None or hoy <= cierre)


def _as_date(value) -> date | None:
    if value is None or isinstance(value, date):
        return value
    return date.fromisoformat(value)


def get_active_convocatoria(db: Session) -> Convocatoria | None:
    candidates = db.execute(
        select(Convocatoria)
        .where(Convocatoria.activa.is_(True))
        .order_by(Convocatoria.id.desc())
    ).scalars().all()
    return next((item for item in candidates if convocatoria_abierta(item)), None)


def occupied_count(db: Session, bloque_id: int) -> int:
    return int(db.query(func.count(Solicitud.id)).filter(
        Solicitud.bloque_id == bloque_id,
        Solicitud.estado.in_(_OCCUPIED_STATES),
    ).scalar() or 0)


def activate_convocatoria(
    db: Session, convocatoria_id: int, *, commit: bool = True
) -> Convocatoria:
    if db.bind.dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:lock_key)"), {"lock_key": 438271})
    else:
        db.execute(
            select(Convocatoria).order_by(Convocatoria.id).with_for_update()
        ).scalars().all()
    target = db.execute(
        select(Convocatoria).where(Convocatoria.id == convocatoria_id).with_for_update()
    ).scalar_one_or_none()
    if target is None:
        raise ValueError("convocatoria no encontrada")
    db.query(Convocatoria).filter(Convocatoria.activa.is_(True)).update(
        {Convocatoria.activa: False}, synchronize_session="fetch"
    )
    target.activa = True
    if commit:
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
    return effective_capacity(db, bloque_id) - occupied_count(db, bloque_id)


def add_quota(
    db: Session,
    bloque_id: int,
    cantidad: int,
    fecha: date,
    actor_usuario_id: int,
    idempotency_key: str,
    *,
    commit: bool = True,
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
    try:
        db.add(item)
        db.flush()
        registrar_auditoria(
            db, "bloque", bloque_id, "AUMENTAR_CUPO", actor_usuario_id,
            f"Incremento de {cantidad} cupos", None,
            snapshot(item, ("id", "bloque_id", "fecha", "cantidad",
                            "actor_usuario_id", "created_at")),
        )
        if commit:
            db.commit()
    except IntegrityError:
        db.rollback()
        existing = db.query(BloqueCupoIncremento).filter_by(
            bloque_id=bloque_id, idempotency_key=idempotency_key
        ).first()
        if existing is None:
            raise
        return existing
    if commit:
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

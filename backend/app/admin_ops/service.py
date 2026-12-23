from sqlalchemy import select
from sqlalchemy.orm import Session

from app.admin_ops.models import AuditoriaOperacion, TransferenciaBloque
from app.admin_ops.audit import registrar_auditoria, snapshot
from app.catalogos.academic_models import Bloque
from app.catalogos.academic_service import OCCUPIED_STATES, available_capacity
from app.solicitudes.models import Solicitud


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
    if available_capacity(db, bloque.id) <= 0:
        try:
            from app.notificaciones.events import encolar_notificacion, publicar_evento
            publicar_evento(
                db, solicitud.id, "BLOQUE_SIN_CUPO",
                {"bloque_nuevo": bloque.nombre, "motivo": "Sin cupo"},
                on_enqueue=encolar_notificacion,
            )
        except Exception:
            pass
        raise ValueError("el bloque no tiene cupo disponible")

    anterior = solicitud.bloque_id
    old_snapshot = snapshot(
        solicitud, ("id", "alumno_id", "convocatoria_id", "carrera_id",
                    "bloque_id", "estado")
    )
    solicitud.bloque_id = bloque.id
    transferencia = TransferenciaBloque(
        solicitud_id=solicitud.id,
        bloque_anterior_id=anterior,
        bloque_nuevo_id=bloque.id,
        motivo=motivo.strip(),
        actor_usuario_id=actor_usuario_id,
    )
    auditoria = registrar_auditoria(
        db, "solicitud", solicitud.id, "TRANSFERENCIA_BLOQUE", actor_usuario_id,
        motivo, old_snapshot,
        snapshot(solicitud, ("id", "alumno_id", "convocatoria_id", "carrera_id",
                             "bloque_id", "estado")),
    )
    db.add_all([transferencia, auditoria])
    db.flush()
    db.commit()
    db.refresh(solicitud)
    # The transfer is already durable at this point.  Notification publication
    # is deliberately best-effort so an SMTP/queue outage cannot undo it.
    try:
        from datetime import datetime

        from app.catalogos.academic_models import BloqueMateriaHorario, Materia
        from app.notificaciones.events import encolar_notificacion, publicar_evento

        def detalle(bloque_id: int) -> tuple[list[str], list[str]]:
            filas = (
                db.query(Materia.nombre, BloqueMateriaHorario.dia_semana,
                         BloqueMateriaHorario.hora_inicio,
                         BloqueMateriaHorario.hora_fin)
                .join(BloqueMateriaHorario,
                      BloqueMateriaHorario.materia_id == Materia.id)
                .filter(BloqueMateriaHorario.bloque_id == bloque_id)
                .order_by(BloqueMateriaHorario.dia_semana,
                          BloqueMateriaHorario.hora_inicio)
                .all()
            )
            materias = [fila[0] for fila in filas]
            horarios = [
                f"{fila[1]} {fila[2].strftime('%H:%M')}-{fila[3].strftime('%H:%M')}"
                for fila in filas
            ]
            return materias, horarios

        materias, horarios = detalle(bloque.id)
        publicar_evento(
            db, solicitud.id, "TRANSFERENCIA_BLOQUE",
            {
                "bloque_anterior": db.get(Bloque, anterior).nombre
                if anterior is not None else "Sin bloque",
                "bloque_nuevo": bloque.nombre,
                "materias": materias,
                "horarios": horarios,
                "fecha": datetime.utcnow().strftime("%d/%m/%Y"),
                "motivo": motivo.strip(),
            },
            on_enqueue=encolar_notificacion,
        )
    except Exception:
        # The pending notification row (when publication reached the database)
        # remains retryable by the existing worker/retry mechanism.
        pass
    return solicitud

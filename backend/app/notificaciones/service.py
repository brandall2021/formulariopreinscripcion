from sqlalchemy.orm import Session
from app.notificaciones.models import Notificacion


def drenar_notificaciones_pendientes(
    db: Session, enqueue, limite: int = 100
) -> int:
    """Requeue durable notifications without changing their idempotency keys."""
    filas = (db.query(Notificacion)
             .filter(Notificacion.estado.in_(("PENDIENTE", "FALLIDA")))
             .order_by(Notificacion.created_at.asc(), Notificacion.id.asc())
             .limit(limite).all())
    encoladas = 0
    for fila in filas:
        try:
            enqueue(fila.id)
            encoladas += 1
        except Exception:
            # Leave it in its current retryable state for the next drain.
            continue
    return encoladas

def enviar_notificacion(notificacion_id: int, sender, whatsapp, db: Session) -> Notificacion:
    row = db.get(Notificacion, notificacion_id)
    if row.estado == "ENVIADA":
        return row
    try:
        if row.canal == "email":
            if row.cuerpo_html is not None:
                sender.send(row.destinatario, row.asunto, row.cuerpo, row.cuerpo_html)
            else:
                sender.send(row.destinatario, row.asunto, row.cuerpo)
        else:
            whatsapp.send(row.destinatario, row.cuerpo)
        row.estado = "ENVIADA"
        row.error = None
    except Exception as exc:
        row.intentos += 1
        row.estado = "FALLIDA"
        row.error = str(exc)
        raise
    finally:
        db.commit()
    return row

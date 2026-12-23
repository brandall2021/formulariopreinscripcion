import hashlib
import json
import logging
from threading import Thread
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.alumnos.models import Alumno
from app.consentimientos.models import Consentimiento
from app.notificaciones.models import Notificacion
from app.notificaciones.plantillas import construir_mensaje_completo
from app.solicitudes.models import Solicitud

logger = logging.getLogger(__name__)


def encolar_notificacion(notificacion_id: int) -> None:
    def enviar() -> None:
        try:
            from worker.tasks import enviar_notificacion
            enviar_notificacion.delay(notificacion_id)
        except Exception:
            logger.exception("no se pudo encolar la notificación %s", notificacion_id)

    # Broker availability must never hold up (or fail) the committed request.
    Thread(target=enviar, daemon=True,
           name=f"enqueue-notification-{notificacion_id}").start()

def publicar_evento(db: Session, solicitud_id: int, evento: str,
                    datos: dict, on_enqueue=None, *, commit: bool = True) -> list[int]:
    sol = db.get(Solicitud, solicitud_id)
    alumno = db.get(Alumno, sol.alumno_id) if sol else None
    nombre = alumno.nombres if alumno else "estudiante"
    numero = sol.numero if sol else str(solicitud_id)
    mensaje = construir_mensaje_completo(db, evento, nombre, numero, datos)
    asunto, cuerpo = mensaje["asunto"], mensaje["cuerpo"]
    canales = ["email"]
    if alumno and db.query(Consentimiento).filter_by(
            alumno_id=alumno.id, canal="whatsapp", aceptado=True).first():
        canales.append("whatsapp")
    ids = []
    for canal in canales:
        cuerpo_html = mensaje["cuerpo_html"] if canal == "email" else None
        datos_clave = {"evento": evento, "asunto": asunto, "cuerpo": cuerpo}
        # Los mensajes planos conservan su clave histórica, también en WhatsApp.
        if cuerpo_html is not None:
            datos_clave["cuerpo_html"] = cuerpo_html
        payload = json.dumps({"mensaje": datos_clave, "datos": datos},
                             sort_keys=True, default=str)
        # Solicitud y versión distinguen dos auditorías con el mismo motivo:
        # cada transición incrementa `version`, así que una observación nueva
        # no se suprime por una anterior idéntica.
        version = sol.version if sol else 0
        key = hashlib.sha256(
            f"{solicitud_id}|{version}|{evento}|{canal}|{payload}".encode()
        ).hexdigest()[:64]
        row = db.query(Notificacion).filter_by(idempotency_key=key).one_or_none()
        if row is None:
            if canal == "email":
                destinatario = alumno.email if alumno else "desconocido@face"
            else:
                destinatario = (alumno.celular or alumno.email) if alumno else "desconocido"
            row = Notificacion(solicitud_id=solicitud_id, evento=evento, canal=canal,
                               destinatario=destinatario, estado="PENDIENTE",
                               asunto=asunto, cuerpo=cuerpo, cuerpo_html=cuerpo_html,
                               idempotency_key=key)
            db.add(row)
            try:
                if commit:
                    db.commit()
                else:
                    db.flush()
            except IntegrityError:
                # Two workers can both observe the missing key.  The unique
                # constraint is the final arbiter; reuse the winner.
                db.rollback()
                row = db.query(Notificacion).filter_by(
                    idempotency_key=key).one()
            if on_enqueue is not None and commit:
                try:
                    on_enqueue(row.id)
                except Exception:
                    # The durable PENDIENTE row is drained by the worker.
                    logger.exception("no se pudo encolar la notificación %s", row.id)
        ids.append(row.id)
    return ids

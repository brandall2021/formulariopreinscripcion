from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auditorias.models import Observacion
from app.catalogos.models import TipoDocumento
from app.documentos.models import Documento
from app.infra.config import get_settings
from app.notificaciones.models import Notificacion
from app.solicitudes.models import Solicitud
import logging

logger = logging.getLogger(__name__)

HORAS_MINIMAS = 48
DIAS_MAXIMOS = 7
MAX_RECORDATORIOS = 2


def observaciones_pendientes(db: Session, solicitud_id: int) -> list[dict]:
    filas = (db.query(TipoDocumento.nombre, Observacion.motivo)
             .join(Documento, Documento.tipo_documento_id == TipoDocumento.id)
             .join(Observacion, Observacion.documento_id == Documento.id)
             .filter(Documento.solicitud_id == solicitud_id,
                     Observacion.resuelta_en.is_(None))
             .order_by(TipoDocumento.nombre.asc()).all())
    return [{"nombre": nombre, "motivo": motivo} for nombre, motivo in filas]


def construir_recordatorio(nombre: str, numero: str,
                           observaciones: list[dict], url: str) -> tuple[str, str]:
    items = "\n".join(f"{i}. {o['nombre']}: {o['motivo']}"
                      for i, o in enumerate(observaciones, 1))
    asunto = "Recordatorio: documentación pendiente – Preinscripción FACE"
    cuerpo = (f"Estimado/a {nombre}:\n\nLe recordamos que la solicitud {numero} "
              f"tiene documentación pendiente de corrección:\n{items}\n\n"
              f"Ingrese a {url} para subir las nuevas versiones y reenviar la solicitud.\n"
              "Si ya realizó la corrección, puede ignorar este mensaje.\n\n"
              "Departamento de Alumnos – FACE")
    return asunto, cuerpo


def enviar_recordatorios(db: Session, ahora: datetime | None = None,
                         on_enqueue=None) -> int:
    ahora = ahora or datetime.utcnow()
    desde = ahora - timedelta(days=DIAS_MAXIMOS)
    hasta = ahora - timedelta(hours=HORAS_MINIMAS)
    base = get_settings().app_base_url.rstrip("/")
    enviados = 0
    for sol in db.query(Solicitud).filter(Solicitud.estado == "PENDIENTE_ALUMNO").all():
        previas = (db.query(Notificacion)
                   .filter(Notificacion.solicitud_id == sol.id,
                           Notificacion.canal == "email",
                           Notificacion.evento.in_(("OBSERVADA", "RECORDATORIO")))
                   .order_by(Notificacion.created_at.asc(), Notificacion.id.asc()).all())
        recordatorios = [fila for fila in previas if fila.evento == "RECORDATORIO"]
        if len(recordatorios) >= MAX_RECORDATORIOS:
            continue
        referencia = previas[-1].created_at if previas else sol.updated_at
        if referencia is None or referencia > hasta or referencia < desde:
            continue
        alumno = db.get(Alumno, sol.alumno_id)
        if alumno is None or not alumno.email:
            continue
        observaciones = observaciones_pendientes(db, sol.id)
        if not observaciones:
            continue
        url = f"{base}/portal/seguimiento/{sol.id}"
        asunto, cuerpo = construir_recordatorio(alumno.nombres, sol.numero or str(sol.id),
                                                observaciones, url)
        clave = f"recordatorio|{sol.id}|{len(recordatorios) + 1}"
        if db.query(Notificacion).filter_by(idempotency_key=clave).one_or_none():
            continue
        fila = Notificacion(solicitud_id=sol.id, evento="RECORDATORIO", canal="email",
                            destinatario=alumno.email, estado="PENDIENTE",
                            asunto=asunto, cuerpo=cuerpo, idempotency_key=clave,
                            created_at=ahora)
        db.add(fila)
        db.flush()
        if on_enqueue is not None:
            try:
                on_enqueue(fila.id)
            except Exception:
                logger.exception("no se pudo encolar el recordatorio %s", fila.id)
        enviados += 1
    db.commit()
    return enviados

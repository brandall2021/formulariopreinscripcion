from app.documentos.service import validar_documentos_solicitud as _validar
from app.infra.celery_app import celery_app
from app.infra.db import SessionLocal
from app.notificaciones.models import Notificacion

@celery_app.task(name="documentos.validar_solicitud", bind=True, max_retries=3)
def validar_documentos_solicitud(self, solicitud_id: int):
    try:
        _validar(solicitud_id)
    except Exception as exc:
        raise self.retry(exc=exc, countdown=30)

@celery_app.task(name="notificaciones.enviar", bind=True, max_retries=5)
def enviar_notificacion(self, notificacion_id: int):
    from app.infra.config import get_settings
    from app.infra.email import EmailSender
    from app.infra.whatsapp import WhatsAppMock
    from app.notificaciones.service import enviar_notificacion as _enviar
    with SessionLocal() as db:
        try:
            _enviar(notificacion_id, EmailSender(get_settings()),
                    WhatsAppMock(), db)
        except Exception as exc:
            row = db.get(Notificacion, notificacion_id)
            raise self.retry(exc=exc, countdown=60 * (row.intentos + 1))

@celery_app.task(name="notificaciones.recordar_observaciones")
def recordar_observaciones():
    from app.notificaciones.recordatorios import enviar_recordatorios
    from app.notificaciones.events import encolar_notificacion
    with SessionLocal() as db:
        return enviar_recordatorios(db, on_enqueue=encolar_notificacion)

@celery_app.task(name="notificaciones.drenar_pendientes")
def drenar_notificaciones_pendientes():
    from app.notificaciones.service import drenar_notificaciones_pendientes as _drenar
    from app.notificaciones.events import encolar_notificacion
    with SessionLocal() as db:
        return _drenar(db, encolar_notificacion)


@celery_app.task(name="alumnos.purgar", bind=True, max_retries=5)
def purgar_alumno(self, operacion_id: str):
    from app.alumnos.purge_service import (
        COMPLETADA,
        PENDIENTE,
        PROCESANDO,
        REINTENTABLE,
        marcar_purga_reintentable,
        procesar_purga,
    )
    from app.alumnos.purge_models import PurgaAlumno
    from app.infra.config import get_settings
    from app.infra.storage import ObjectStore

    with SessionLocal() as db:
        try:
            store = ObjectStore(get_settings())
            operacion = procesar_purga(operacion_id, db, store)
            return {"id": str(operacion.id), "estado": operacion.estado}
        except Exception:
            actual = None
            try:
                actual = db.get(PurgaAlumno, operacion_id)
                if actual is not None:
                    if actual.estado == COMPLETADA:
                        return {"id": str(operacion_id), "estado": COMPLETADA}
                    if actual.estado == PENDIENTE:
                        marcar_purga_reintentable(
                            db, operacion_id, "WORKER_ERROR",
                            expected_states=(PENDIENTE,),
                        )
                    if (
                        self.request.retries >= self.max_retries
                        and actual.estado in (PENDIENTE, REINTENTABLE)
                    ):
                        marcar_purga_reintentable(
                            db, operacion_id, "REINTENTOS_AGOTADOS",
                            expected_states=(PENDIENTE, REINTENTABLE),
                        )
            except Exception:
                db.rollback()
            if self.request.retries >= self.max_retries:
                if actual is not None and actual.estado == PROCESANDO:
                    return {"id": str(operacion_id), "estado": PROCESANDO}
                return {"id": str(operacion_id), "estado": REINTENTABLE}
            raise self.retry(
                exc=RuntimeError("purga reintentable"),
                countdown=60 * 2 ** self.request.retries,
            )

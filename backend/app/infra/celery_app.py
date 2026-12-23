from celery import Celery
from celery.schedules import crontab
from app.infra.config import get_settings

celery_app = Celery("face", broker=get_settings().redis_url,
                    backend=get_settings().redis_url)
celery_app.conf.update(
    task_track_started=True,
    task_acks_late=True,
    timezone="America/Argentina/Buenos_Aires",
    broker_connection_retry=False,
    broker_transport_options={
        "socket_connect_timeout": 1,
        "socket_timeout": 1,
        "retry_on_timeout": False,
    },
    beat_schedule={
        "recordar-observaciones": {
            "task": "notificaciones.recordar_observaciones",
            "schedule": crontab(hour=9, minute=0),
        },
        "drenar-notificaciones-pendientes": {
            "task": "notificaciones.drenar_pendientes",
            "schedule": crontab(minute="*/5"),
        },
    },
)

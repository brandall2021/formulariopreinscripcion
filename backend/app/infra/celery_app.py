from celery import Celery
from celery.schedules import crontab
from app.infra.config import get_settings

celery_app = Celery("face", broker=get_settings().redis_url,
                    backend=get_settings().redis_url)
celery_app.conf.update(
    task_track_started=True,
    task_acks_late=True,
    timezone="America/Argentina/Buenos_Aires",
    beat_schedule={
        "recordar-observaciones": {
            "task": "notificaciones.recordar_observaciones",
            "schedule": crontab(hour=9, minute=0),
        },
    },
)

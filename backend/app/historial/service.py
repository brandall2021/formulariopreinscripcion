from sqlalchemy.orm import Session

from app.historial.models import HistorialEstado

ETIQUETAS = {
    "BORRADOR": "Borrador",
    "RECIBIDA": "Solicitud recibida",
    "EN_VALIDACION": "Validación de archivos",
    "EN_AUDITORIA": "Auditoría documental",
    "OBSERVADA": "Documentación observada",
    "PENDIENTE_ALUMNO": "Corrección pendiente",
    "REENVIADA": "Documentación reenviada",
    "EN_REAUDITORIA": "Nueva auditoría",
    "DOCUMENTACION_APROBADA": "Documentación aprobada",
    "FINALIZADA": "Trámite finalizado",
    "RECHAZADA": "Solicitud rechazada",
}

DESCRIPCIONES = {
    "RECIBIDA": "Recibimos la preinscripción y la documentación.",
    "EN_VALIDACION": "Se verifican formato y legibilidad de los archivos.",
    "EN_AUDITORIA": "El equipo de admisión revisa la documentación.",
    "OBSERVADA": "Se detectaron observaciones en la documentación.",
    "PENDIENTE_ALUMNO": "La solicitud espera la corrección del alumno.",
    "REENVIADA": "El alumno volvió a enviar la documentación corregida.",
    "EN_REAUDITORIA": "El equipo de admisión revisa la nueva versión.",
    "DOCUMENTACION_APROBADA": "La documentación quedó aprobada.",
    "FINALIZADA": "El trámite de preinscripción finalizó.",
    "RECHAZADA": "La solicitud fue rechazada.",
}


def _actor_publico(actor: str) -> str:
    if "@" in (actor or ""):
        return "Equipo de admisión"
    if actor == "alumno":
        return "Alumno"
    if actor == "sistema":
        return "Sistema"
    return actor or "Sistema"


def eventos(db: Session, solicitud_id: int, publico: bool = False) -> list[dict]:
    filas = (db.query(HistorialEstado)
             .filter(HistorialEstado.solicitud_id == solicitud_id)
             .order_by(HistorialEstado.fecha.asc(), HistorialEstado.id.asc()).all())
    return [_serializar(fila, publico) for fila in filas]


def _serializar(fila: HistorialEstado, publico: bool) -> dict:
    return {
        "estado_anterior": fila.estado_anterior,
        "estado_nuevo": fila.estado_nuevo,
        "etiqueta": ETIQUETAS.get(fila.estado_nuevo, fila.estado_nuevo),
        "descripcion": DESCRIPCIONES.get(fila.estado_nuevo),
        "fecha": fila.fecha,
        "motivo": fila.motivo,
        "actor": _actor_publico(fila.actor) if publico else fila.actor,
    }

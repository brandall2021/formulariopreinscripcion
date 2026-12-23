import json
import re
from datetime import date, datetime, time

from app.admin_ops.models import AuditoriaOperacion

_SENSITIVE = re.compile(
    r"(?:password|passwd|secret|api[_ -]?key|access[_ -]?token|refresh[_ -]?token|"
    r"authorization|bearer\s+[a-z0-9._~-]+)",
    re.IGNORECASE,
)


def _safe(value: str | None) -> str | None:
    if value is None:
        return None
    if _SENSITIVE.search(value):
        raise ValueError("el valor de auditoría contiene información sensible")
    return value


def snapshot(item, fields: tuple[str, ...]) -> str:
    values = {}
    for field in fields:
        value = getattr(item, field, None)
        if isinstance(value, (datetime, date, time)):
            value = value.isoformat()
        values[field] = value
    encoded = json.dumps(values, ensure_ascii=False, separators=(",", ":"), sort_keys=False)
    _safe(encoded)
    return encoded


def registrar_auditoria(
    db,
    entidad: str,
    entidad_id: int,
    accion: str,
    actor_usuario_id: int,
    motivo: str | None = None,
    valor_anterior: str | None = None,
    valor_nuevo: str | None = None,
) -> AuditoriaOperacion:
    """Append a validated business change without credentials or network data."""
    motivo = _safe(motivo.strip() if motivo else None)
    valor_anterior = _safe(valor_anterior)
    valor_nuevo = _safe(valor_nuevo)
    event = AuditoriaOperacion(
        entidad=entidad,
        entidad_id=entidad_id,
        accion=accion,
        actor_usuario_id=actor_usuario_id,
        motivo=motivo.strip() if motivo else None,
        valor_anterior=valor_anterior,
        valor_nuevo=valor_nuevo,
    )
    db.add(event)
    return event

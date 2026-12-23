from app.admin_ops.models import AuditoriaOperacion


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
    """Append business changes without accepting credentials or network data."""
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

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class TransferenciaBloqueIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    bloque_nuevo_id: int
    motivo: str = Field(min_length=1)


class TransferenciaBloqueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    solicitud_id: int
    bloque_anterior_id: int | None
    bloque_nuevo_id: int
    motivo: str
    actor_usuario_id: int
    created_at: datetime


class AuditoriaOperacionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    entidad: str
    entidad_id: int
    accion: str
    actor_usuario_id: int
    motivo: str | None
    valor_anterior: str | None
    valor_nuevo: str | None
    created_at: datetime


TransferenciaBloqueCreate = TransferenciaBloqueIn
TransferenciaBloqueResponse = TransferenciaBloqueOut
AuditoriaOperacionResponse = AuditoriaOperacionOut

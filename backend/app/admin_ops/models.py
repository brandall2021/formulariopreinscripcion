from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.infra.db import Base


class TransferenciaBloque(Base):
    __tablename__ = "transferencias_bloque"
    __table_args__ = (
        Index("ix_transferencias_bloque_solicitud", "solicitud_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    solicitud_id: Mapped[int] = mapped_column(ForeignKey("solicitudes.id"), nullable=False)
    bloque_anterior_id: Mapped[int | None] = mapped_column(
        ForeignKey("bloques.id"), nullable=True
    )
    bloque_nuevo_id: Mapped[int] = mapped_column(ForeignKey("bloques.id"), nullable=False)
    motivo: Mapped[str] = mapped_column(Text, nullable=False)
    actor_usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )


class AuditoriaOperacion(Base):
    __tablename__ = "auditorias_operaciones"
    __table_args__ = (
        Index("ix_auditorias_operaciones_entidad_fecha", "entidad", "entidad_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    entidad: Mapped[str] = mapped_column(String(80), nullable=False)
    entidad_id: Mapped[int] = mapped_column(Integer, nullable=False)
    accion: Mapped[str] = mapped_column(String(80), nullable=False)
    actor_usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"), nullable=False)
    motivo: Mapped[str | None] = mapped_column(Text, nullable=True)
    valor_anterior: Mapped[str | None] = mapped_column(Text, nullable=True)
    valor_nuevo: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, nullable=False
    )


# Names used by the administrative API vocabulary.
TransferenciaBloqueAdministrativa = TransferenciaBloque
AuditoriaAccion = AuditoriaOperacion

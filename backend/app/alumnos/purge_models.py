from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.infra.db import Base


class PurgaAlumno(Base):
    __tablename__ = "eliminaciones_alumnos"
    __table_args__ = (
        Index("ix_eliminaciones_alumnos_estado_created_at", "estado", "created_at"),
        Index("ix_eliminaciones_alumnos_alumno_id", "alumno_id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    alumno_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    actor: Mapped[str] = mapped_column(String(255))
    estado: Mapped[str] = mapped_column(String(20))
    intentos: Mapped[int] = mapped_column(Integer, default=0)
    ultimo_error_code: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

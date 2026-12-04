from datetime import datetime
from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column
from app.infra.db import Base

class Documento(Base):
    __tablename__ = "documentos"
    __table_args__ = (
        Index("uq_documentos_slot", "solicitud_id", "tipo_documento_id", "orden",
              unique=True, postgresql_where=text("estado <> 'REEMPLAZADO'")),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    solicitud_id: Mapped[int] = mapped_column(ForeignKey("solicitudes.id"))
    tipo_documento_id: Mapped[int] = mapped_column(ForeignKey("tipos_documentos.id"))
    orden: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    estado: Mapped[str] = mapped_column(String(30), default="PENDIENTE")
    version_vigente_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class DocumentoVersion(Base):
    __tablename__ = "documento_versiones"
    __table_args__ = (UniqueConstraint("documento_id", "numero"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    documento_id: Mapped[int] = mapped_column(ForeignKey("documentos.id"))
    numero: Mapped[int] = mapped_column(Integer)
    object_key: Mapped[str] = mapped_column(String(500))
    mime: Mapped[str] = mapped_column(String(100))
    bytes: Mapped[int] = mapped_column(Integer)
    checksum: Mapped[str] = mapped_column(String(64))
    creado_por: Mapped[str] = mapped_column(String(255))
    creado_en: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

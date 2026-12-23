from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Time,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.infra.db import Base


class Materia(Base):
    __tablename__ = "materias"

    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(160))
    activa: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Bloque(Base):
    __tablename__ = "bloques"

    id: Mapped[int] = mapped_column(primary_key=True)
    convocatoria_id: Mapped[int] = mapped_column(ForeignKey("convocatorias.id"))
    carrera_id: Mapped[int] = mapped_column(ForeignKey("carreras.id"))
    nombre: Mapped[str] = mapped_column(String(160))
    cupo_inicial: Mapped[int] = mapped_column(Integer)
    activo: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    horarios: Mapped[list["BloqueMateriaHorario"]] = relationship(
        back_populates="bloque", cascade="all, delete-orphan"
    )
    incrementos: Mapped[list["BloqueCupoIncremento"]] = relationship(
        back_populates="bloque", cascade="all, delete-orphan"
    )


class BloqueMateriaHorario(Base):
    __tablename__ = "bloques_materias_horarios"
    __table_args__ = (
        UniqueConstraint("bloque_id", "materia_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    bloque_id: Mapped[int] = mapped_column(ForeignKey("bloques.id"))
    materia_id: Mapped[int] = mapped_column(ForeignKey("materias.id"))
    dia_semana: Mapped[int] = mapped_column(Integer)
    hora_inicio: Mapped[time] = mapped_column(Time)
    hora_fin: Mapped[time] = mapped_column(Time)

    bloque: Mapped["Bloque"] = relationship(back_populates="horarios")
    materia: Mapped["Materia"] = relationship()


class BloqueCupoIncremento(Base):
    __tablename__ = "bloques_cupos_incrementos"
    __table_args__ = (
        UniqueConstraint("bloque_id", "idempotency_key"),
        CheckConstraint("cantidad > 0", name="ck_bloques_cupos_incrementos_cantidad_positiva"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    bloque_id: Mapped[int] = mapped_column(ForeignKey("bloques.id"))
    fecha: Mapped[date] = mapped_column(Date)
    cantidad: Mapped[int] = mapped_column(Integer)
    actor_usuario_id: Mapped[int] = mapped_column(ForeignKey("usuarios.id"))
    idempotency_key: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    bloque: Mapped["Bloque"] = relationship(back_populates="incrementos")

from datetime import date, time

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def _hhmm(value: time | str) -> time:
    if isinstance(value, str):
        try:
            parsed = time.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("la hora debe tener formato HH:MM") from exc
        if len(value) != 5 or value[2] != ":":
            raise ValueError("la hora debe tener formato HH:MM")
        return parsed
    if value.second or value.microsecond:
        raise ValueError("la hora debe tener formato HH:MM")
    return value


class MateriaCreate(BaseModel):
    nombre: str = Field(min_length=1, max_length=160)
    activa: bool = True


class MateriaUpdate(BaseModel):
    nombre: str | None = Field(default=None, min_length=1, max_length=160)
    activa: bool | None = None


class MateriaOut(MateriaCreate):
    id: int
    model_config = ConfigDict(from_attributes=True)


class HorarioCreate(BaseModel):
    materia_id: int
    dia_semana: int = Field(ge=1, le=7)
    hora_inicio: time
    hora_fin: time

    @field_validator("hora_inicio", "hora_fin", mode="before")
    @classmethod
    def validate_hhmm(cls, value):
        return _hhmm(value)

    @model_validator(mode="after")
    def validate_range(self):
        if self.hora_inicio >= self.hora_fin:
            raise ValueError("hora_inicio debe ser menor que hora_fin")
        return self


class HorarioOut(HorarioCreate):
    id: int
    bloque_id: int
    model_config = ConfigDict(from_attributes=True)


class BloqueCreate(BaseModel):
    convocatoria_id: int
    carrera_id: int
    nombre: str = Field(min_length=1, max_length=160)
    cupo_inicial: int = Field(ge=0)
    activo: bool = True
    horarios: list[HorarioCreate] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_unique_subjects(self):
        ids = [item.materia_id for item in self.horarios]
        if len(ids) != len(set(ids)):
            raise ValueError("materia duplicada dentro del bloque")
        return self


class BloqueUpdate(BaseModel):
    carrera_id: int | None = None
    nombre: str | None = Field(default=None, min_length=1, max_length=160)
    cupo_inicial: int | None = Field(default=None, ge=0)
    activo: bool | None = None


class BloqueOut(BloqueCreate):
    id: int
    model_config = ConfigDict(from_attributes=True)


class CupoIncrementoCreate(BaseModel):
    bloque_id: int
    cantidad: int = Field(gt=0)
    fecha: date
    actor_usuario_id: int
    idempotency_key: str = Field(min_length=1, max_length=255)


class CupoIncrementoOut(CupoIncrementoCreate):
    id: int
    created_at: object
    model_config = ConfigDict(from_attributes=True)


class ConvocatoriaActivaOut(BaseModel):
    id: int
    nombre: str
    anio: int
    activa: bool
    model_config = ConfigDict(from_attributes=True)


class BloqueDetalleOut(BloqueOut):
    horarios: list[HorarioOut] = Field(default_factory=list)

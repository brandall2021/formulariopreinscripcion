from datetime import date, datetime
from pydantic import BaseModel

class SolicitudOut(BaseModel):
    id: int
    numero: str | None = None
    dni: str
    tipo_ingresante: str
    estado: str
    version: int
    created_at: datetime
    updated_at: datetime
    convocatoria_id: int
    carrera_id: int
    bloque_id: int | None = None
    bloque: str | None = None
    horarios: list[dict] = []
    apellido: str | None = None
    nombres: str | None = None
    email: str | None = None
    celular: str | None = None
    fecha_nacimiento: date | None = None
    domicilio: str | None = None
    discapacidad: bool = False
    acepta_declaracion: bool = False

    model_config = {"from_attributes": True}

class ConfirmacionOut(BaseModel):
    numero: str
    fecha: datetime
    estado: str
    comprobante: str
    bloque: str | None = None
    horarios: list[dict] = []

class BloqueSeleccionIn(BaseModel):
    bloque_id: int

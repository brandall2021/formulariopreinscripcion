from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auditorias.models import Observacion
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.catalogos.academic_models import Bloque, BloqueMateriaHorario, Materia
from app.documentos.models import Documento
from app.historial.service import ETIQUETAS
from app.historial.service import eventos as eventos_historial
from app.infra.db import get_db
from app.solicitudes.models import Solicitud

router = APIRouter(prefix="/consulta", tags=["consulta"])


class ConsultaIn(BaseModel):
    numero: str = Field(min_length=1, max_length=30)
    dni: str = Field(min_length=1, max_length=20)


class HistorialPublicoOut(BaseModel):
    id: int
    tipo: str
    estado_anterior: str | None = None
    estado_nuevo: str
    etiqueta: str
    descripcion: str | None = None
    fecha: datetime
    motivo: str | None = None
    actor: str


def _solo_digitos(valor: str) -> str:
    return "".join(ch for ch in valor if ch.isdigit())


@router.post("")
def consultar(data: ConsultaIn, db: Session = Depends(get_db)):
    numero = data.numero.strip().upper()
    dni = _solo_digitos(data.dni)
    solicitud = None
    if numero and dni:
        solicitud = (db.query(Solicitud)
                     .filter(Solicitud.numero == numero, Solicitud.dni == dni)
                     .first())
    if solicitud is None:
        raise HTTPException(404, "No encontramos una solicitud con esos datos. Revisá el número y el DNI.")

    conv = db.get(Convocatoria, solicitud.convocatoria_id)
    carrera = db.get(Carrera, solicitud.carrera_id)
    bloque = db.get(Bloque, solicitud.bloque_id) if solicitud.bloque_id else None
    horarios = []
    if bloque:
        horarios = [{"materia": materia.nombre, "dia_semana": horario.dia_semana,
                     "hora_inicio": horario.hora_inicio.isoformat(),
                     "hora_fin": horario.hora_fin.isoformat()}
                    for horario, materia in db.query(BloqueMateriaHorario, Materia)
                    .join(Materia, Materia.id == BloqueMateriaHorario.materia_id)
                    .filter(BloqueMateriaHorario.bloque_id == bloque.id).all()]
    observaciones = (db.query(TipoDocumento.nombre, Observacion.motivo)
                     .join(Documento, Documento.tipo_documento_id == TipoDocumento.id)
                     .join(Observacion, Observacion.documento_id == Documento.id)
                     .filter(Documento.solicitud_id == solicitud.id,
                             Observacion.resuelta_en.is_(None))
                     .order_by(TipoDocumento.nombre.asc()).all())
    historial_publico = [
        HistorialPublicoOut.model_validate(evento).model_dump(mode="json")
        for evento in eventos_historial(db, solicitud.id, publico=True)
    ]
    return {
        "numero": solicitud.numero,
        "estado": solicitud.estado,
        "estado_etiqueta": ETIQUETAS.get(solicitud.estado, solicitud.estado),
        "carrera": carrera.nombre if carrera else None,
        "convocatoria": conv.nombre if conv else None,
        "anio": conv.anio if conv else None,
        "bloque": bloque.nombre if bloque else None,
        "horarios": horarios,
        "tipo_ingresante": solicitud.tipo_ingresante,
        "fecha_presentacion": solicitud.created_at,
        "documentos_observados": [{"nombre": nombre, "motivo": motivo}
                                  for nombre, motivo in observaciones],
        "historial": historial_publico,
    }

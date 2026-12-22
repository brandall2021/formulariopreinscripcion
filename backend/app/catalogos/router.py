from fastapi import APIRouter, Depends, HTTPException
from datetime import time

from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session
from app.catalogos.models import Carrera, Convocatoria, RequisitoDocumental, TipoDocumento
from app.catalogos.academic_models import Bloque
from app.catalogos.academic_service import (
    get_active_convocatoria, list_available_blocks, effective_capacity,
    available_capacity, convocatoria_abierta,
)
from app.infra.db import get_db

router = APIRouter(prefix="/catalogos", tags=["catalogos"])

class ConvocatoriaOut(BaseModel):
    id: int
    nombre: str
    anio: int
    activa: bool
    model_config = {"from_attributes": True}

class CarreraOut(BaseModel):
    id: int
    nombre: str
    codigo: str
    activa: bool
    model_config = {"from_attributes": True}

class TipoDocumentoOut(BaseModel):
    id: int
    codigo: str
    nombre: str
    descripcion: str | None
    formatos: str
    tamano_maximo_bytes: int
    model_config = {"from_attributes": True}

class RequisitoOut(BaseModel):
    id: int
    convocatoria_id: int
    carrera_id: int
    tipo_ingresante: str
    tipo_documento_id: int
    obligatorio: bool
    model_config = {"from_attributes": True}


class PublicConvocatoriaOut(BaseModel):
    id: int
    nombre: str
    anio: int
    activa: bool
    model_config = ConfigDict(from_attributes=True)


class PublicMateriaHorarioOut(BaseModel):
    nombre: str
    dia_semana: int
    hora_inicio: time
    hora_fin: time


class PublicBloqueOut(BaseModel):
    id: int
    convocatoria_id: int
    carrera_id: int
    nombre: str
    cupo_inicial: int
    incrementos: int
    capacidad_efectiva: int
    ocupados: int
    disponibles: int
    materias: list[PublicMateriaHorarioOut]

def _block_detail(db, block):
    effective = effective_capacity(db, block.id)
    available = available_capacity(db, block.id)
    return {
        "id": block.id, "convocatoria_id": block.convocatoria_id,
        "carrera_id": block.carrera_id, "nombre": block.nombre,
        "cupo_inicial": block.cupo_inicial, "activo": block.activo,
        "incrementos": effective - block.cupo_inicial,
        "capacidad_efectiva": effective, "ocupados": effective - available,
        "disponibles": available,
        "materias": [{
            "nombre": schedule.materia.nombre,
            "dia_semana": schedule.dia_semana,
            "hora_inicio": schedule.hora_inicio,
            "hora_fin": schedule.hora_fin,
        } for schedule in block.horarios],
    }

@router.get("/convocatoria-activa", response_model=PublicConvocatoriaOut | None)
def convocatoria_activa(db: Session = Depends(get_db)):
    return get_active_convocatoria(db)

@router.get("/bloques", response_model=list[PublicBloqueOut])
def bloques(carrera_id: int, db: Session = Depends(get_db)):
    active = get_active_convocatoria(db)
    if active is None:
        return []
    carrera = db.query(Carrera).filter_by(id=carrera_id, activa=True).first()
    if carrera is None:
        return []
    return [_block_detail(db, item) for item in list_available_blocks(db, active.id, carrera_id)]

@router.get("/bloques/{item_id}", response_model=PublicBloqueOut)
def bloque(item_id: int, db: Session = Depends(get_db)):
    active = get_active_convocatoria(db)
    if active is None:
        raise HTTPException(status_code=404, detail="bloque no encontrado")
    item = db.query(Bloque).filter_by(id=item_id, activo=True,
                                      convocatoria_id=active.id).first()
    if item is None:
        raise HTTPException(status_code=404, detail="bloque no encontrado")
    carrera = db.query(Carrera).filter_by(id=item.carrera_id, activa=True).first()
    if carrera is None:
        raise HTTPException(status_code=404, detail="bloque no encontrado")
    return _block_detail(db, item)

@router.get("/convocatorias", response_model=list[ConvocatoriaOut])
def convocatorias(db: Session = Depends(get_db)):
    return [item for item in db.query(Convocatoria).filter_by(activa=True).all()
            if convocatoria_abierta(item)]

@router.get("/carreras", response_model=list[CarreraOut])
def carreras(db: Session = Depends(get_db)):
    return db.query(Carrera).filter_by(activa=True).order_by(Carrera.id).all()

@router.get("/tipos-documentos", response_model=list[TipoDocumentoOut])
def tipos_documentos(db: Session = Depends(get_db)):
    return db.query(TipoDocumento).all()

@router.get("/requisitos", response_model=list[RequisitoOut])
def requisitos(convocatoria_id: int, carrera_id: int,
               tipo_ingresante: str, db: Session = Depends(get_db)):
    return db.query(RequisitoDocumental).filter_by(
        convocatoria_id=convocatoria_id, carrera_id=carrera_id,
        tipo_ingresante=tipo_ingresante).all()

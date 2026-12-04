from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth.deps import require_roles
from app.infra.db import get_db
from app.notificaciones.models import PlantillaEmail
from app.notificaciones.plantillas import (
    DEFAULTS, EVENTOS, VARIABLES, construir_contexto, preparar_plantilla,
    plantilla_vigente, renderizar_mensaje,
)

router = APIRouter(prefix="/admin/plantillas", tags=["plantillas"],
                   dependencies=[Depends(require_roles("admin"))])


class PlantillaIn(BaseModel):
    asunto: str
    cuerpo: str
    cuerpo_html: str | None = None


def _salida(evento: str, plantilla: dict[str, str | None], updated_at=None,
            updated_by: str = "Valor por defecto") -> dict:
    return {"evento": evento, "asunto": plantilla["asunto"], "cuerpo": plantilla["cuerpo"],
            "cuerpo_html": plantilla.get("cuerpo_html"),
            "updated_at": updated_at, "updated_by": updated_by}


@router.get("")
def listar(db: Session = Depends(get_db)):
    filas = {f.evento: f for f in db.query(PlantillaEmail).all()}
    plantillas = []
    for evento in EVENTOS:
        fila = filas.get(evento)
        if fila is None:
            plantillas.append(_salida(evento, DEFAULTS[evento]))
        else:
            plantillas.append(_salida(evento, plantilla_vigente(db, evento),
                                      fila.updated_at, fila.updated_by))
    return {"plantillas": plantillas, "variables": VARIABLES}


@router.put("/{evento}")
def guardar(evento: str, data: PlantillaIn, db: Session = Depends(get_db),
            claims: dict = Depends(require_roles("admin"))):
    if evento not in EVENTOS:
        raise HTTPException(404, "evento sin plantilla editable")
    try:
        plantilla = preparar_plantilla(data.asunto, data.cuerpo, data.cuerpo_html)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

    fila = db.query(PlantillaEmail).filter_by(evento=evento).one_or_none()
    if fila is None:
        fila = PlantillaEmail(evento=evento, **plantilla,
                             updated_by=str(claims.get("sub", "")))
        db.add(fila)
    else:
        fila.asunto = plantilla["asunto"]
        fila.cuerpo = plantilla["cuerpo"]
        fila.cuerpo_html = plantilla["cuerpo_html"]
        fila.updated_by = str(claims.get("sub", ""))
    db.commit()
    db.refresh(fila)
    return _salida(evento, plantilla_vigente(db, evento), fila.updated_at, fila.updated_by)


@router.post("/{evento}/preview")
def preview(evento: str, data: PlantillaIn):
    if evento not in EVENTOS:
        raise HTTPException(404, "evento sin plantilla editable")
    try:
        plantilla = preparar_plantilla(data.asunto, data.cuerpo, data.cuerpo_html)
        contexto = construir_contexto(
            "Ana Pérez", "FACE-2026-00001",
            {"observaciones": [], "rechazados": []},
        )
        return renderizar_mensaje(plantilla, contexto)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

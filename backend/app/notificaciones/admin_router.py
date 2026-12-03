from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.auth.deps import require_roles
from app.infra.db import get_db
from app.notificaciones.models import PlantillaEmail
from app.notificaciones.plantillas import (
    DEFAULTS, EVENTOS, VARIABLES, placeholders_desconocidos, plantilla_vigente,
)

router = APIRouter(prefix="/admin/plantillas", tags=["plantillas"],
                   dependencies=[Depends(require_roles("admin"))])


class PlantillaIn(BaseModel):
    asunto: str
    cuerpo: str


def _salida(evento: str, plantilla: dict[str, str], updated_at=None,
            updated_by: str = "Valor por defecto") -> dict:
    return {"evento": evento, "asunto": plantilla["asunto"], "cuerpo": plantilla["cuerpo"],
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
    asunto = data.asunto.strip()
    cuerpo = data.cuerpo.strip()
    if not asunto or len(asunto) > 200:
        raise HTTPException(422, "el asunto debe tener entre 1 y 200 caracteres")
    if not cuerpo or len(cuerpo) > 5000:
        raise HTTPException(422, "el cuerpo debe tener entre 1 y 5000 caracteres")
    desconocidas = placeholders_desconocidos(f"{asunto}\n{cuerpo}")
    if desconocidas:
        raise HTTPException(
            422, f"variables desconocidas: {', '.join(desconocidas)}")

    fila = db.query(PlantillaEmail).filter_by(evento=evento).one_or_none()
    if fila is None:
        fila = PlantillaEmail(evento=evento, asunto=asunto, cuerpo=cuerpo,
                              updated_by=str(claims.get("sub", "")))
        db.add(fila)
    else:
        fila.asunto = asunto
        fila.cuerpo = cuerpo
        fila.updated_by = str(claims.get("sub", ""))
    db.commit()
    db.refresh(fila)
    return _salida(evento, plantilla_vigente(db, evento), fila.updated_at, fila.updated_by)

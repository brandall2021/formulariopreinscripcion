import re
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auth.deps import require_roles
from app.catalogos.models import Carrera, Convocatoria
from app.infra.db import get_db
from app.notificaciones.models import Notificacion
from app.solicitudes.models import Solicitud

router = APIRouter(prefix="/alumnos", tags=["alumnos"],
                   dependencies=[Depends(require_roles("admin", "auditor"))])
solicitudes_router = APIRouter(prefix="/solicitudes", tags=["alumnos"])

_EVENTOS_REENVIABLES = ("OBSERVADA", "APROBADA", "RECHAZADA")
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class AlumnoPatchIn(BaseModel):
    email: str | None = None
    celular: str | None = None
    domicilio: str | None = None


class ReenviarNotificacionIn(BaseModel):
    evento: Literal["OBSERVADA", "APROBADA", "RECHAZADA"]


def _normalizar_dni(valor: str) -> str:
    digitos = "".join(ch for ch in valor if ch.isdigit())
    if len(digitos) < 6 or len(digitos) > 8:
        raise HTTPException(422, "DNI inválido")
    return digitos


def _ficha(db: Session, alumno: Alumno) -> dict:
    filas = (db.query(Solicitud, Convocatoria, Carrera)
             .join(Convocatoria, Solicitud.convocatoria_id == Convocatoria.id)
             .join(Carrera, Solicitud.carrera_id == Carrera.id)
             .filter(Solicitud.alumno_id == alumno.id)
             .order_by(Solicitud.created_at.desc(), Solicitud.id.desc()).all())
    solicitudes = [{
        "id": sol.id,
        "numero": sol.numero,
        "estado": sol.estado,
        "tipo_ingresante": sol.tipo_ingresante,
        "convocatoria": conv.nombre,
        "anio": conv.anio,
        "carrera": car.nombre,
        "created_at": sol.created_at,
    } for sol, conv, car in filas]
    notificaciones = [{
        "id": n.id,
        "solicitud_id": n.solicitud_id,
        "evento": n.evento,
        "canal": n.canal,
        "destinatario": n.destinatario,
        "estado": n.estado,
        "asunto": n.asunto,
        "created_at": n.created_at,
    } for n in (db.query(Notificacion)
                .join(Solicitud, Notificacion.solicitud_id == Solicitud.id)
                .filter(Solicitud.alumno_id == alumno.id)
                .order_by(Notificacion.created_at.desc(), Notificacion.id.desc())
                .limit(10).all())]
    return {
        "id": alumno.id,
        "apellido": alumno.apellido,
        "nombres": alumno.nombres,
        "dni": alumno.dni,
        "fecha_nacimiento": alumno.fecha_nacimiento,
        "email": alumno.email,
        "celular": alumno.celular,
        "domicilio": alumno.domicilio,
        "discapacidad": alumno.discapacidad,
        "solicitudes": solicitudes,
        "notificaciones": notificaciones,
    }


@router.get("")
def buscar(q: str | None = None, dni: str | None = None,
           db: Session = Depends(get_db)):
    if dni:
        alumno_dni = _normalizar_dni(dni)
        filtro = Alumno.dni == alumno_dni
    else:
        texto = (q or "").strip()
        if len(texto) < 2:
            raise HTTPException(422, "Ingresá al menos 2 caracteres para buscar.")
        solo_digitos = "".join(ch for ch in texto if ch.isdigit())
        if solo_digitos and all(ch in "0123456789. " for ch in texto):
            if len(solo_digitos) < 3:
                raise HTTPException(422, "Ingresá al menos 3 dígitos del DNI.")
            filtro = Alumno.dni.like(f"%{solo_digitos}%")
        else:
            patron = f"%{texto}%"
            condiciones = [Alumno.apellido.ilike(patron), Alumno.nombres.ilike(patron),
                           Alumno.email.ilike(patron)]
            if len(solo_digitos) >= 3:
                condiciones.append(Alumno.dni.like(f"%{solo_digitos}%"))
            filtro = or_(*condiciones)
    alumnos = (db.query(Alumno).filter(filtro)
               .order_by(Alumno.apellido.asc(), Alumno.nombres.asc()).limit(20).all())
    return [_ficha(db, alumno) for alumno in alumnos]


@router.patch("/{alumno_id}", dependencies=[Depends(require_roles("admin"))])
def actualizar(alumno_id: int, data: AlumnoPatchIn, db: Session = Depends(get_db)):
    alumno = db.get(Alumno, alumno_id)
    if alumno is None:
        raise HTTPException(404, "alumno no encontrado")

    if "email" in data.model_fields_set:
        email = (data.email or "").strip().lower()
        if not _EMAIL_RE.fullmatch(email):
            raise HTTPException(422, "email inválido")
        duplicado = (db.query(Alumno)
                     .filter(Alumno.email == email, Alumno.id != alumno.id).first())
        if duplicado is not None:
            raise HTTPException(409, "email ya registrado por otro alumno")
        alumno.email = email

    if "celular" in data.model_fields_set:
        celular = (data.celular or "").strip()
        alumno.celular = celular or None

    if "domicilio" in data.model_fields_set:
        domicilio = (data.domicilio or "").strip()
        alumno.domicilio = domicilio or None

    db.commit()
    return _ficha(db, alumno)


@solicitudes_router.post("/{solicitud_id}/notificaciones/reenviar", status_code=201,
                         dependencies=[Depends(require_roles("admin", "auditor"))])
def reenviar_notificacion(solicitud_id: int, data: ReenviarNotificacionIn,
                          db: Session = Depends(get_db)):
    solicitud = db.get(Solicitud, solicitud_id)
    if solicitud is None:
        raise HTTPException(404, "solicitud no encontrada")
    original = (db.query(Notificacion)
                .filter_by(solicitud_id=solicitud_id, evento=data.evento, canal="email")
                .order_by(Notificacion.created_at.desc(), Notificacion.id.desc()).first())
    if original is None:
        raise HTTPException(404, "no hay una notificación previa de ese evento para reenviar")

    alumno = db.get(Alumno, solicitud.alumno_id)
    fila = Notificacion(
        solicitud_id=solicitud_id,
        evento=data.evento,
        canal="email",
        destinatario=(alumno.email if alumno else original.destinatario),
        estado="PENDIENTE",
        asunto=original.asunto,
        cuerpo=original.cuerpo,
        idempotency_key=f"reenvio|{solicitud_id}|{data.evento}|{uuid.uuid4().hex}",
    )
    db.add(fila)
    db.commit()

    from worker.tasks import enviar_notificacion
    enviar_notificacion.delay(fila.id)
    return {"id": fila.id, "solicitud_id": solicitud_id, "evento": fila.evento,
            "destinatario": fila.destinatario, "estado": fila.estado}

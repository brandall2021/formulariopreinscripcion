import logging
import math
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, field_validator
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auth.deps import require_roles
from app.auth.models import Usuario
from app.admin_ops.audit import registrar_auditoria, snapshot
from app.catalogos.models import Carrera, Convocatoria
from app.infra.db import get_db
from app.notificaciones.models import Notificacion
from app.notificaciones.events import encolar_notificacion
from app.solicitudes.models import Solicitud

router = APIRouter(prefix="/alumnos", tags=["alumnos"],
                   dependencies=[Depends(require_roles("admin", "auditor"))])
solicitudes_router = APIRouter(prefix="/solicitudes", tags=["alumnos"])

_EVENTOS_REENVIABLES = ("OBSERVADA", "APROBADA", "RECHAZADA")
logger = logging.getLogger("app.alumnos")


def _dni_digitos(valor: str) -> str:
    if not valor or not all(ch.isdigit() or ch in ". " for ch in valor):
        raise ValueError("DNI inválido")
    digitos = "".join(ch for ch in valor if ch.isdigit())
    if len(digitos) < 6 or len(digitos) > 8:
        raise ValueError("DNI inválido")
    return digitos


def _texto_obligatorio(valor: str) -> str:
    texto = valor.strip()
    if not texto:
        raise ValueError("campo obligatorio")
    return texto


class AlumnoIn(BaseModel):
    apellido: str
    nombres: str
    dni: str
    fecha_nacimiento: str | None = None
    email: EmailStr
    celular: str | None = None
    domicilio: str | None = None
    discapacidad: bool = False

    @field_validator("apellido", "nombres", mode="before")
    @classmethod
    def normalizar_nombre(cls, valor):
        return _texto_obligatorio(str(valor or ""))

    @field_validator("dni", mode="before")
    @classmethod
    def normalizar_dni(cls, valor):
        return _dni_digitos(str(valor or ""))

    @field_validator("email", mode="before")
    @classmethod
    def normalizar_email(cls, valor):
        return str(valor or "").strip().lower()

    @field_validator("fecha_nacimiento", "celular", "domicilio", mode="before")
    @classmethod
    def normalizar_opcional(cls, valor):
        if valor is None:
            return None
        texto = str(valor).strip()
        return texto or None


class AlumnoPatchIn(BaseModel):
    apellido: str | None = None
    nombres: str | None = None
    dni: str | None = None
    fecha_nacimiento: str | None = None
    email: EmailStr | None = None
    celular: str | None = None
    domicilio: str | None = None
    discapacidad: bool | None = None

    @field_validator("apellido", "nombres", mode="before")
    @classmethod
    def normalizar_nombre(cls, valor):
        if valor is None:
            return None
        return _texto_obligatorio(str(valor))

    @field_validator("dni", mode="before")
    @classmethod
    def normalizar_dni(cls, valor):
        if valor is None:
            return None
        return _dni_digitos(str(valor))

    @field_validator("email", mode="before")
    @classmethod
    def normalizar_email(cls, valor):
        if valor is None:
            return None
        return str(valor).strip().lower()

    @field_validator("fecha_nacimiento", "celular", "domicilio", mode="before")
    @classmethod
    def normalizar_opcional(cls, valor):
        if valor is None:
            return None
        texto = str(valor).strip()
        return texto or None


class ReenviarNotificacionIn(BaseModel):
    evento: Literal["OBSERVADA", "APROBADA", "RECHAZADA"]


def _normalizar_dni(valor: str) -> str:
    try:
        return _dni_digitos(valor)
    except ValueError:
        raise HTTPException(422, "DNI inválido")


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
        "activo": alumno.activo,
        "solicitudes": solicitudes,
        "notificaciones": notificaciones,
    }


@router.get("")
def buscar(q: str | None = None, dni: str | None = None,
           estado: Literal["todos", "activos", "inactivos"] = "todos",
           page: int = Query(1, ge=1),
           page_size: int = Query(25, ge=1, le=100),
           db: Session = Depends(get_db)):
    consulta = db.query(Alumno)
    if dni:
        alumno_dni = _normalizar_dni(dni)
        consulta = consulta.filter(Alumno.dni == alumno_dni)
    elif q is not None and q.strip():
        texto = q.strip()
        if len(texto) < 2:
            raise HTTPException(422, "Ingresá al menos 2 caracteres para buscar.")
        solo_digitos = "".join(ch for ch in texto if ch.isdigit())
        if solo_digitos and all(ch in "0123456789. " for ch in texto):
            if len(solo_digitos) < 3:
                raise HTTPException(422, "Ingresá al menos 3 dígitos del DNI.")
            consulta = consulta.filter(Alumno.dni.like(f"%{solo_digitos}%"))
        else:
            patron = f"%{texto}%"
            condiciones = [Alumno.apellido.ilike(patron), Alumno.nombres.ilike(patron),
                           Alumno.email.ilike(patron)]
            if len(solo_digitos) >= 3:
                condiciones.append(Alumno.dni.like(f"%{solo_digitos}%"))
            consulta = consulta.filter(or_(*condiciones))
    if estado == "activos":
        consulta = consulta.filter(Alumno.activo.is_(True))
    elif estado == "inactivos":
        consulta = consulta.filter(Alumno.activo.is_(False))
    total = consulta.count()
    alumnos = (consulta.order_by(
        Alumno.apellido.asc(), Alumno.nombres.asc(), Alumno.id.asc())
        .offset((page - 1) * page_size).limit(page_size).all())
    return {
        "items": [_ficha(db, alumno) for alumno in alumnos],
        "page": page,
        "page_size": page_size,
        "total": total,
        "pages": math.ceil(total / page_size) if total else 0,
    }


def _validar_unicidad(
    db: Session, email: str, dni: str, exclude_id: int | None = None
) -> None:
    consulta = db.query(Alumno).filter(or_(Alumno.email == email, Alumno.dni == dni))
    if exclude_id is not None:
        consulta = consulta.filter(Alumno.id != exclude_id)
    duplicado = consulta.first()
    if duplicado is not None:
        raise HTTPException(409, "email o DNI ya registrado por otro alumno")


@router.post("", status_code=status.HTTP_201_CREATED,
             dependencies=[Depends(require_roles("admin"))])
def crear(data: AlumnoIn, db: Session = Depends(get_db),
          claims: dict = Depends(require_roles("admin"))):
    email = str(data.email)
    _validar_unicidad(db, email, data.dni)
    alumno = Alumno(
        apellido=data.apellido,
        nombres=data.nombres,
        dni=data.dni,
        fecha_nacimiento=data.fecha_nacimiento,
        email=email,
        celular=data.celular,
        domicilio=data.domicilio,
        discapacidad=data.discapacidad,
        activo=True,
    )
    db.add(alumno)
    db.flush()
    actor = db.query(Usuario).filter_by(
        email=str(claims.get("sub", "")).strip().lower(), activo=True
    ).first()
    if actor is not None:
        registrar_auditoria(
            db, "alumno", alumno.id, "CREAR_ALUMNO", actor.id,
            "Alta administrativa", None,
            snapshot(alumno, ("id", "apellido", "nombres", "dni",
                              "fecha_nacimiento", "email", "celular",
                              "domicilio", "discapacidad", "activo")),
        )
    db.commit()
    db.refresh(alumno)
    logger.info("alumno crear actor=%s objetivo_id=%s",
                claims.get("sub"), alumno.id)
    return _ficha(db, alumno)


@router.patch("/{alumno_id}", dependencies=[Depends(require_roles("admin"))])
def actualizar(alumno_id: int, data: AlumnoPatchIn, db: Session = Depends(get_db),
               claims: dict = Depends(require_roles("admin"))):
    alumno = db.get(Alumno, alumno_id)
    if alumno is None:
        raise HTTPException(404, "alumno no encontrado")

    email = str(data.email) if "email" in data.model_fields_set and data.email else alumno.email
    dni = data.dni if "dni" in data.model_fields_set and data.dni else alumno.dni
    _validar_unicidad(db, email, dni, alumno.id)

    old = snapshot(alumno, ("id", "apellido", "nombres", "dni",
                            "fecha_nacimiento", "email", "celular",
                            "domicilio", "discapacidad", "activo"))
    for campo in data.model_fields_set:
        valor = getattr(data, campo)
        if campo in ("apellido", "nombres", "dni", "email") and valor is None:
            raise HTTPException(422, f"{campo} obligatorio")
        if campo == "email" and valor is not None:
            valor = str(valor)
        setattr(alumno, campo, valor)

    actor = db.query(Usuario).filter_by(
        email=str(claims.get("sub", "")).strip().lower(), activo=True
    ).first()
    if actor is not None:
        registrar_auditoria(
            db, "alumno", alumno.id, "ACTUALIZAR_ALUMNO", actor.id,
            "Actualización administrativa", old,
            snapshot(alumno, ("id", "apellido", "nombres", "dni",
                              "fecha_nacimiento", "email", "celular",
                              "domicilio", "discapacidad", "activo")),
        )
    db.commit()
    logger.info("alumno actualizar actor=%s objetivo_id=%s",
                claims.get("sub"), alumno.id)
    return _ficha(db, alumno)


def _cambiar_estado(alumno_id: int, activo: bool, db: Session, claims: dict):
    alumno = db.get(Alumno, alumno_id)
    if alumno is None:
        raise HTTPException(404, "alumno no encontrado")
    old = snapshot(alumno, ("id", "apellido", "nombres", "dni",
                            "fecha_nacimiento", "email", "celular",
                            "domicilio", "discapacidad", "activo"))
    alumno.activo = activo
    actor = db.query(Usuario).filter_by(
        email=str(claims.get("sub", "")).strip().lower(), activo=True
    ).first()
    if actor is not None:
        registrar_auditoria(
            db, "alumno", alumno.id,
            "ACTIVAR_ALUMNO" if activo else "DESACTIVAR_ALUMNO",
            actor.id, "Cambio de estado", old,
            snapshot(alumno, ("id", "apellido", "nombres", "dni",
                              "fecha_nacimiento", "email", "celular",
                              "domicilio", "discapacidad", "activo")),
        )
    db.commit()
    accion = "activar" if activo else "desactivar"
    logger.info("alumno %s actor=%s objetivo_id=%s",
                accion, claims.get("sub"), alumno.id)
    return _ficha(db, alumno)


@router.post("/{alumno_id}/desactivar",
             dependencies=[Depends(require_roles("admin"))])
def desactivar(alumno_id: int, db: Session = Depends(get_db),
               claims: dict = Depends(require_roles("admin"))):
    return _cambiar_estado(alumno_id, False, db, claims)


@router.post("/{alumno_id}/activar",
             dependencies=[Depends(require_roles("admin"))])
def activar(alumno_id: int, db: Session = Depends(get_db),
            claims: dict = Depends(require_roles("admin"))):
    return _cambiar_estado(alumno_id, True, db, claims)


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

    encolar_notificacion(fila.id)
    return {"id": fila.id, "solicitud_id": solicitud_id, "evento": fila.evento,
            "destinatario": fila.destinatario, "estado": fila.estado}

from datetime import date, datetime, time

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.deps import require_roles
from app.auth.models import Usuario
from app.admin_ops.audit import registrar_auditoria, snapshot
from app.alumnos.models import Alumno
from app.catalogos.academic_models import (
    Bloque,
    BloqueCupoIncremento,
    BloqueMateriaHorario,
    Materia,
)
from app.catalogos.academic_schemas import (
    BloqueCreate,
    BloqueUpdate,
    HorarioCreate,
    MateriaCreate,
    MateriaUpdate,
)
from app.catalogos.academic_service import (
    activate_convocatoria,
    add_quota,
    available_capacity,
    effective_capacity,
    occupied_count,
)
from app.solicitudes.models import Solicitud
from app.catalogos.academic_service import _OCCUPIED_STATES
from app.catalogos.models import Convocatoria
from app.catalogos.models import Carrera
from app.infra.db import get_db

router = APIRouter(prefix="/admin", tags=["catalogos-admin"])
admin = Depends(require_roles("admin"))
reader = Depends(require_roles("admin", "auditor"))


class ConvocatoriaCreate(BaseModel):
    nombre: str = Field(min_length=1, max_length=120)
    anio: int
    fecha_apertura: date | None = None
    fecha_cierre: date | None = None
    activa: bool = False

    @model_validator(mode="after")
    def validate_dates(self):
        if self.fecha_apertura and self.fecha_cierre and self.fecha_apertura > self.fecha_cierre:
            raise ValueError("fecha_apertura debe ser menor o igual que fecha_cierre")
        return self


class ConvocatoriaUpdate(BaseModel):
    nombre: str | None = Field(default=None, min_length=1, max_length=120)
    anio: int | None = None
    fecha_apertura: date | None = None
    fecha_cierre: date | None = None

    @model_validator(mode="after")
    def validate_dates(self):
        if (self.fecha_apertura and self.fecha_cierre
                and self.fecha_apertura > self.fecha_cierre):
            raise ValueError("fecha_apertura debe ser menor o igual que fecha_cierre")
        return self


class HorarioUpdate(BaseModel):
    materia_id: int | None = None
    dia_semana: int | None = Field(default=None, ge=1, le=7)
    hora_inicio: time | None = None
    hora_fin: time | None = None

    @field_validator("hora_inicio", "hora_fin", mode="before")
    @classmethod
    def validate_hhmm(cls, value):
        if isinstance(value, str):
            try:
                parsed = time.fromisoformat(value)
            except ValueError as exc:
                raise ValueError("la hora debe tener formato HH:MM") from exc
            if len(value) != 5 or value[2] != ":":
                raise ValueError("la hora debe tener formato HH:MM")
            return parsed
        if value is not None and (value.second or value.microsecond):
            raise ValueError("la hora debe tener formato HH:MM")
        return value


class QuotaCreate(BaseModel):
    cantidad: int = Field(gt=0)
    fecha: date
    idempotency_key: str = Field(min_length=1, max_length=255)


class AdminConvocatoriaOut(BaseModel):
    id: int
    nombre: str
    anio: int
    fecha_apertura: date | None
    fecha_cierre: date | None
    activa: bool
    model_config = {"from_attributes": True}


class AdminMateriaOut(BaseModel):
    id: int
    nombre: str
    activa: bool
    model_config = {"from_attributes": True}


class AdminHorarioOut(BaseModel):
    id: int
    bloque_id: int
    materia_id: int
    dia_semana: int
    hora_inicio: time
    hora_fin: time
    model_config = {"from_attributes": True}


class AdminBloqueOut(BaseModel):
    id: int
    convocatoria_id: int
    carrera_id: int
    nombre: str
    cupo_inicial: int
    activo: bool
    horarios: list[AdminHorarioOut] = Field(default_factory=list)
    model_config = {"from_attributes": True}


class AdminQuotaOut(BaseModel):
    id: int
    bloque_id: int
    cantidad: int
    fecha: date
    actor_usuario_id: int
    idempotency_key: str
    created_at: datetime
    model_config = {"from_attributes": True}


class OccupancyOut(BaseModel):
    bloque_id: int
    cupo_inicial: int
    incrementos: int
    capacidad_efectiva: int
    ocupados: int
    disponibles: int


class AssignedStudentOut(BaseModel):
    solicitud_id: int
    alumno_id: int
    dni: str
    apellido: str
    nombres: str
    email: str
    estado: str
    convocatoria_id: int
    carrera_id: int


def _not_found(message: str = "recurso no encontrado"):
    raise HTTPException(status.HTTP_404_NOT_FOUND, message)


def _actor(db: Session, claims: dict) -> Usuario:
    user = db.query(Usuario).filter_by(
        email=str(claims.get("sub", "")).strip().lower(), activo=True
    ).first()
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "usuario no autorizado")
    return user


def _conv(db: Session, item_id: int) -> Convocatoria:
    item = db.get(Convocatoria, item_id)
    if item is None:
        _not_found("convocatoria no encontrada")
    return item


def _block(db: Session, item_id: int) -> Bloque:
    item = db.get(Bloque, item_id)
    if item is None:
        _not_found("bloque no encontrado")
    return item


def _schedule(item: BloqueMateriaHorario) -> dict:
    return {
        "id": item.id,
        "bloque_id": item.bloque_id,
        "materia_id": item.materia_id,
        "dia_semana": item.dia_semana,
        "hora_inicio": item.hora_inicio,
        "hora_fin": item.hora_fin,
    }


@router.get("/convocatorias", response_model=list[AdminConvocatoriaOut],
            dependencies=[reader])
def list_convocatorias(db: Session = Depends(get_db)):
    return db.query(Convocatoria).order_by(Convocatoria.id).all()


@router.post("/convocatorias", response_model=AdminConvocatoriaOut,
             dependencies=[admin])
def create_convocatoria(payload: ConvocatoriaCreate, db: Session = Depends(get_db),
                        claims: dict = Depends(require_roles("admin"))):
    values = payload.model_dump(exclude={"activa"})
    for key in ("fecha_apertura", "fecha_cierre"):
        if isinstance(values.get(key), date):
            values[key] = values[key].isoformat()
    item = Convocatoria(**values, activa=False)
    db.add(item)
    db.flush()
    if payload.activa:
        item = activate_convocatoria(db, item.id, commit=False)
    actor = _actor(db, claims)
    registrar_auditoria(db, "convocatoria", item.id, "CREAR_CONVOCATORIA",
                        actor.id, "Alta administrativa", None,
                        snapshot(item, ("id", "nombre", "anio", "fecha_apertura",
                                        "fecha_cierre", "activa")))
    db.commit()
    db.refresh(item)
    return item


@router.patch("/convocatorias/{item_id}", response_model=AdminConvocatoriaOut,
              dependencies=[admin])
def update_convocatoria(item_id: int, payload: ConvocatoriaUpdate,
                        db: Session = Depends(get_db),
                        claims: dict = Depends(require_roles("admin"))):
    item = _conv(db, item_id)
    values = payload.model_dump(exclude_unset=True)
    apertura = values.get("fecha_apertura", item.fecha_apertura)
    cierre = values.get("fecha_cierre", item.fecha_cierre)
    if isinstance(apertura, str):
        apertura = date.fromisoformat(apertura)
    if isinstance(cierre, str):
        cierre = date.fromisoformat(cierre)
    if apertura and cierre and apertura > cierre:
        raise HTTPException(422, "fecha_apertura debe ser menor o igual que fecha_cierre")
    old = snapshot(item, ("id", "nombre", "anio", "fecha_apertura",
                          "fecha_cierre", "activa"))
    for key, value in values.items():
        # Convocatoria dates intentionally remain VARCHAR(10) for compatibility
        # with the original schema and legacy rows.
        setattr(item, key, value.isoformat() if isinstance(value, date) else value)
    actor = _actor(db, claims)
    registrar_auditoria(db, "convocatoria", item.id, "ACTUALIZAR_CONVOCATORIA",
                        actor.id, "Actualización administrativa", old,
                        snapshot(item, ("id", "nombre", "anio", "fecha_apertura",
                                        "fecha_cierre", "activa")))
    db.commit()
    db.refresh(item)
    return item


@router.post("/convocatorias/{item_id}/activar", response_model=AdminConvocatoriaOut,
             dependencies=[admin])
def activate(item_id: int, db: Session = Depends(get_db),
             claims: dict = Depends(require_roles("admin"))):
    try:
        item = _conv(db, item_id)
        old = snapshot(item, ("id", "nombre", "anio", "fecha_apertura",
                              "fecha_cierre", "activa"))
        item = activate_convocatoria(db, item_id, commit=False)
        actor = _actor(db, claims)
        registrar_auditoria(db, "convocatoria", item.id, "ACTIVAR_CONVOCATORIA",
                            actor.id, "Activación administrativa", old,
                            snapshot(item, ("id", "nombre", "anio", "fecha_apertura",
                                            "fecha_cierre", "activa")))
        db.commit()
        db.refresh(item)
        return item
    except ValueError as exc:
        _not_found(str(exc))


@router.post("/convocatorias/{item_id}/desactivar", response_model=AdminConvocatoriaOut,
             dependencies=[admin])
def deactivate(item_id: int, db: Session = Depends(get_db),
               claims: dict = Depends(require_roles("admin"))):
    item = _conv(db, item_id)
    old = snapshot(item, ("id", "nombre", "anio", "fecha_apertura",
                          "fecha_cierre", "activa"))
    item.activa = False
    actor = _actor(db, claims)
    registrar_auditoria(db, "convocatoria", item.id, "DESACTIVAR_CONVOCATORIA",
                        actor.id, "Desactivación administrativa", old,
                        snapshot(item, ("id", "nombre", "anio", "fecha_apertura",
                                        "fecha_cierre", "activa")))
    db.commit()
    db.refresh(item)
    return item


@router.get("/materias", response_model=list[AdminMateriaOut], dependencies=[reader])
def list_materias(db: Session = Depends(get_db)):
    return db.query(Materia).order_by(Materia.id).all()


@router.post("/materias", response_model=AdminMateriaOut, dependencies=[admin])
def create_materia(payload: MateriaCreate, db: Session = Depends(get_db),
                   claims: dict = Depends(require_roles("admin"))):
    item = Materia(**payload.model_dump())
    db.add(item)
    db.flush()
    actor = _actor(db, claims)
    registrar_auditoria(db, "materia", item.id, "CREAR_MATERIA",
                        actor.id, "Alta administrativa",
                        None, snapshot(item, ("id", "nombre", "activa")))
    db.commit()
    db.refresh(item)
    return item


@router.patch("/materias/{item_id}", response_model=AdminMateriaOut, dependencies=[admin])
def update_materia(item_id: int, payload: MateriaUpdate,
                   db: Session = Depends(get_db),
                   claims: dict = Depends(require_roles("admin"))):
    item = db.get(Materia, item_id)
    if item is None:
        _not_found("materia no encontrada")
    old = snapshot(item, ("id", "nombre", "activa"))
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    actor = _actor(db, claims)
    registrar_auditoria(db, "materia", item.id, "ACTUALIZAR_MATERIA",
                        actor.id, "Actualización administrativa", old,
                        snapshot(item, ("id", "nombre", "activa")))
    db.commit()
    db.refresh(item)
    return item


@router.get("/bloques", response_model=list[AdminBloqueOut], dependencies=[reader])
def list_bloques(db: Session = Depends(get_db)):
    return db.query(Bloque).order_by(Bloque.id).all()


@router.post("/bloques", response_model=AdminBloqueOut, dependencies=[admin])
def create_bloque(payload: BloqueCreate, db: Session = Depends(get_db),
                  claims: dict = Depends(require_roles("admin"))):
    if db.get(Convocatoria, payload.convocatoria_id) is None:
        _not_found("convocatoria no encontrada")
    carrera = db.get(Carrera, payload.carrera_id)
    if carrera is None:
        _not_found("carrera no encontrada")
    if not carrera.activa:
        raise HTTPException(422, "la carrera está inactiva")
    item = Bloque(**payload.model_dump(exclude={"horarios"}))
    db.add(item)
    db.flush()
    for schedule in payload.horarios:
        if db.get(Materia, schedule.materia_id) is None:
            db.rollback()
            _not_found("materia no encontrada")
        item.horarios.append(BloqueMateriaHorario(**schedule.model_dump()))
    actor = _actor(db, claims)
    registrar_auditoria(db, "bloque", item.id, "CREAR_BLOQUE",
                        actor.id, "Alta administrativa", None,
                        snapshot(item, ("id", "convocatoria_id", "carrera_id",
                                         "nombre", "cupo_inicial", "activo")))
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "relación duplicada") from exc
    db.refresh(item)
    return item


@router.patch("/bloques/{item_id}", response_model=AdminBloqueOut,
              dependencies=[admin])
def update_bloque(item_id: int, payload: BloqueUpdate,
                  db: Session = Depends(get_db),
                  claims: dict = Depends(require_roles("admin"))):
    item = db.execute(select(Bloque).where(Bloque.id == item_id).with_for_update()).scalar_one_or_none()
    if item is None:
        _not_found("bloque no encontrado")
    values = payload.model_dump(exclude_unset=True)
    old = snapshot(item, ("id", "convocatoria_id", "carrera_id", "nombre",
                          "cupo_inicial", "activo"))
    if "carrera_id" in values:
        carrera = db.get(Carrera, values["carrera_id"])
        if carrera is None:
            _not_found("carrera no encontrada")
        if not carrera.activa:
            raise HTTPException(422, "la carrera está inactiva")
    if "cupo_inicial" in values:
        incrementos = effective_capacity(db, item_id) - item.cupo_inicial
        if values["cupo_inicial"] + incrementos < occupied_count(db, item_id):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "el cupo efectivo no puede ser menor que las solicitudes ocupadas",
            )
    for key, value in values.items():
        setattr(item, key, value)
    actor = _actor(db, claims)
    registrar_auditoria(db, "bloque", item.id, "ACTUALIZAR_BLOQUE",
                        actor.id, "Actualización administrativa", old,
                        snapshot(item, ("id", "convocatoria_id", "carrera_id",
                                        "nombre", "cupo_inicial", "activo")))
    db.commit()
    db.refresh(item)
    return item


@router.post("/bloques/{item_id}/horarios", response_model=AdminHorarioOut,
             dependencies=[admin])
def create_horario(item_id: int, payload: HorarioCreate,
                   db: Session = Depends(get_db),
                   claims: dict = Depends(require_roles("admin"))):
    block = _block(db, item_id)
    if db.get(Materia, payload.materia_id) is None:
        _not_found("materia no encontrada")
    if any(item.materia_id == payload.materia_id for item in block.horarios):
        raise HTTPException(status.HTTP_409_CONFLICT, "materia duplicada dentro del bloque")
    item = BloqueMateriaHorario(bloque_id=item_id, **payload.model_dump())
    db.add(item)
    db.flush()
    actor = _actor(db, claims)
    registrar_auditoria(
        db, "horario", item.id, "CREAR_HORARIO", actor.id,
        "Alta administrativa", None,
        snapshot(item, ("id", "bloque_id", "materia_id", "dia_semana",
                        "hora_inicio", "hora_fin")),
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "relación duplicada") from exc
    db.refresh(item)
    return item


@router.patch("/bloques/{item_id}/horarios/{schedule_id}",
              response_model=AdminHorarioOut, dependencies=[admin])
def update_horario(item_id: int, schedule_id: int, payload: HorarioUpdate,
                    db: Session = Depends(get_db),
                    claims: dict = Depends(require_roles("admin"))):
    _block(db, item_id)
    item = db.query(BloqueMateriaHorario).filter_by(
        id=schedule_id, bloque_id=item_id
    ).first()
    if item is None:
        _not_found("horario no encontrado")
    if payload.materia_id is not None:
        if db.get(Materia, payload.materia_id) is None:
            _not_found("materia no encontrada")
        duplicate = db.query(BloqueMateriaHorario).filter(
            BloqueMateriaHorario.bloque_id == item_id,
            BloqueMateriaHorario.materia_id == payload.materia_id,
            BloqueMateriaHorario.id != schedule_id,
        ).first()
        if duplicate is not None:
            raise HTTPException(status.HTTP_409_CONFLICT, "materia duplicada dentro del bloque")
    old = snapshot(item, ("id", "bloque_id", "materia_id", "dia_semana",
                          "hora_inicio", "hora_fin"))
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    if item.hora_inicio >= item.hora_fin:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY,
                            "hora_inicio debe ser menor que hora_fin")
    actor = _actor(db, claims)
    registrar_auditoria(
        db, "horario", item.id, "ACTUALIZAR_HORARIO", actor.id,
        "Actualización administrativa", old,
        snapshot(item, ("id", "bloque_id", "materia_id", "dia_semana",
                        "hora_inicio", "hora_fin")),
    )
    db.commit()
    db.refresh(item)
    return item


@router.get("/bloques/{item_id}/cupos", response_model=list[AdminQuotaOut],
            dependencies=[reader])
def quota_history(item_id: int, db: Session = Depends(get_db)):
    _block(db, item_id)
    return db.query(BloqueCupoIncremento).filter(
        BloqueCupoIncremento.bloque_id == item_id
    ).order_by(BloqueCupoIncremento.fecha, BloqueCupoIncremento.id).all()


@router.delete("/bloques/{item_id}/horarios/{schedule_id}", dependencies=[admin])
def delete_horario(item_id: int, schedule_id: int, db: Session = Depends(get_db),
                   claims: dict = Depends(require_roles("admin"))):
    _block(db, item_id)
    item = db.query(BloqueMateriaHorario).filter_by(
        id=schedule_id, bloque_id=item_id
    ).first()
    if item is None:
        _not_found("horario no encontrado")
    old = snapshot(item, ("id", "bloque_id", "materia_id", "dia_semana",
                          "hora_inicio", "hora_fin"))
    actor = _actor(db, claims)
    registrar_auditoria(
        db, "horario", item.id, "ELIMINAR_HORARIO", actor.id,
        "Baja administrativa", old, None,
    )
    db.delete(item)
    db.commit()
    return {"ok": True}


@router.post("/bloques/{item_id}/cupos", response_model=AdminQuotaOut,
             dependencies=[admin])
def create_cupo(item_id: int, payload: QuotaCreate,
                claims: dict = Depends(require_roles("admin")),
                db: Session = Depends(get_db)):
    actor = _actor(db, claims)
    try:
        item = add_quota(db, item_id, payload.cantidad, payload.fecha,
                         actor.id, payload.idempotency_key, commit=False)
        db.commit()
        db.refresh(item)
        return item
    except ValueError as exc:
        if "no encontrado" in str(exc):
            _not_found(str(exc))
        raise HTTPException(422, str(exc)) from exc


@router.get("/bloques/{item_id}/ocupacion", response_model=OccupancyOut,
            dependencies=[reader])
def occupancy(item_id: int, db: Session = Depends(get_db)):
    _block(db, item_id)
    effective = effective_capacity(db, item_id)
    available = available_capacity(db, item_id)
    return {
        "bloque_id": item_id,
        "cupo_inicial": db.get(Bloque, item_id).cupo_inicial,
        "incrementos": effective - db.get(Bloque, item_id).cupo_inicial,
        "capacidad_efectiva": effective,
        "ocupados": effective - available,
        "disponibles": available,
    }


@router.get("/bloques/{item_id}/alumnos", response_model=list[AssignedStudentOut],
            dependencies=[reader])
def assigned_students(item_id: int, db: Session = Depends(get_db)):
    _block(db, item_id)
    rows = (db.query(Solicitud, Alumno)
            .join(Alumno, Alumno.id == Solicitud.alumno_id)
            .filter(Solicitud.bloque_id == item_id,
                    Solicitud.estado.in_(_OCCUPIED_STATES))
            .order_by(Solicitud.id)
            .all())
    return [{
        "solicitud_id": sol.id, "alumno_id": alumno.id, "dni": alumno.dni,
        "apellido": alumno.apellido, "nombres": alumno.nombres,
        "email": alumno.email, "estado": sol.estado,
        "convocatoria_id": sol.convocatoria_id, "carrera_id": sol.carrera_id,
    } for sol, alumno in rows]

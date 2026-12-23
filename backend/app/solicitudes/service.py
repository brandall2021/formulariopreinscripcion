import logging
from datetime import date
from sqlalchemy import select, text
from sqlalchemy.orm import Session
from app.alumnos.models import Alumno
from app.catalogos.models import Convocatoria, RequisitoDocumental, TipoDocumento
from app.catalogos.academic_models import Bloque
from app.catalogos.academic_service import available_capacity, convocatoria_abierta
from app.documentos.models import Documento
from app.historial.models import HistorialEstado
from app.solicitudes.models import Solicitud
from app.solicitudes.state import transition
from app.notificaciones.events import encolar_notificacion, publicar_evento

logger = logging.getLogger(__name__)

def _siguiente_numero(db: Session, anio: int, convocatoria_id: int) -> str:
    db.execute(text("CREATE SEQUENCE IF NOT EXISTS solicitud_numero_seq START 1"))
    n = db.execute(text("SELECT nextval('solicitud_numero_seq')")).scalar()
    return f"FACE-{anio}-{n:05d}"

def registrar_transicion(db: Session, sol: Solicitud, nuevo: str,
                         actor: str, motivo: str | None = None,
                         commit: bool = True) -> Solicitud:
    anterior = sol.estado
    estado_final = transition(anterior, nuevo)
    sol.estado = estado_final
    sol.version += 1
    db.add(HistorialEstado(solicitud_id=sol.id, estado_anterior=anterior,
                           estado_nuevo=estado_final, actor=actor, motivo=motivo))
    if commit:
        db.commit()
    return sol

def crear_borrador(db: Session, email: str, data: dict) -> Solicitud:
    # The public student payload never selects a convocatoria.  Resolve it
    # from the current server-side window before touching student data.
    conv = get_active_open_convocatoria(db)
    if conv is None:
        raise ValueError("No hay una convocatoria activa y abierta.")
    alumno = db.query(Alumno).filter_by(email=email.strip().lower()).first()
    if alumno is None:
        alumno = Alumno(apellido=data["apellido"], nombres=data["nombres"],
                        dni=data["dni"], fecha_nacimiento=data.get("fecha_nacimiento"),
                        email=email.strip().lower(), celular=data.get("celular"),
                        domicilio=data.get("domicilio"),
                        discapacidad=bool(data.get("discapacidad", False)))
        db.add(alumno)
        db.flush()
    for campo in ("fecha_nacimiento", "domicilio", "discapacidad"):
        if data.get(campo) is not None:
            setattr(alumno, campo, data[campo])
    sol = Solicitud(numero=None, alumno_id=alumno.id, convocatoria_id=conv.id,
                    carrera_id=data["carrera_id"],
                    tipo_ingresante=data["tipo_ingresante"],
                    dni=alumno.dni, estado="BORRADOR",
                    declaracion_aceptada_en=data.get("declaracion_aceptada_en"))
    db.add(sol)
    db.commit()
    publicar_evento(db, sol.id, "SOLICITUD_CREADA", {},
                    on_enqueue=encolar_notificacion)
    return sol


def get_active_open_convocatoria(db: Session) -> Convocatoria | None:
    candidates = (db.query(Convocatoria).filter(Convocatoria.activa.is_(True))
                  .order_by(Convocatoria.id.desc()).all())
    return next((item for item in candidates if convocatoria_abierta(item)), None)


def _validar_bloque(db: Session, sol: Solicitud, bloque_id: int) -> Bloque:
    conv = get_active_open_convocatoria(db)
    if conv is None or sol.convocatoria_id != conv.id:
        raise ValueError("No hay una convocatoria activa y abierta.")
    block = db.get(Bloque, bloque_id)
    if (block is None or not block.activo or block.convocatoria_id != conv.id
            or block.carrera_id != sol.carrera_id):
        raise ValueError("El bloque no está disponible para la carrera y convocatoria.")
    return block


def bloque_detalle(db: Session, sol: Solicitud) -> tuple[str | None, list[dict]]:
    if sol.bloque_id is None:
        return None, []
    from app.catalogos.academic_models import BloqueMateriaHorario, Materia
    block = db.get(Bloque, sol.bloque_id)
    if block is None:
        return None, []
    horarios = [
        {"materia": materia.nombre, "dia_semana": horario.dia_semana,
         "hora_inicio": horario.hora_inicio.isoformat(),
         "hora_fin": horario.hora_fin.isoformat()}
        for horario, materia in (
            db.query(BloqueMateriaHorario, Materia)
            .join(Materia, Materia.id == BloqueMateriaHorario.materia_id)
            .filter(BloqueMateriaHorario.bloque_id == block.id)
             .order_by(BloqueMateriaHorario.dia_semana,
                       BloqueMateriaHorario.hora_inicio, Materia.nombre)
            .all()
        )
    ]
    return block.nombre, horarios


def seleccionar_bloque(db: Session, solicitud_id: int, bloque_id: int) -> Solicitud:
    sol = db.execute(select(Solicitud).where(Solicitud.id == solicitud_id)
                     .with_for_update()).scalar_one_or_none()
    if sol is None:
        raise ValueError("solicitud no encontrada")
    if sol.estado != "BORRADOR":
        raise ValueError("La solicitud confirmada no puede cambiar de bloque.")
    block = _validar_bloque(db, sol, bloque_id)
    if available_capacity(db, block.id) <= 0:
        publicar_evento(db, sol.id, "BLOQUE_SIN_CUPO",
                        {"bloque_nuevo": block.nombre, "motivo": "Sin cupo"},
                        on_enqueue=encolar_notificacion)
        raise ValueError("El bloque no tiene cupos disponibles.")
    sol.bloque_id = bloque_id
    sol.version += 1
    db.commit()
    db.refresh(sol)
    return sol

def confirmar(db: Session, solicitud_id: int, version: int,
              on_confirm=None) -> Solicitud:
    # Un solo bloqueo y un solo commit: número, estado e historial se
    # persisten juntos. La segunda confirmación (reintento/doble click)
    # se rechaza antes de consumir otro número de la secuencia.
    sol = db.execute(
        select(Solicitud).where(Solicitud.id == solicitud_id).with_for_update()
    ).scalar_one_or_none()
    if sol is None:
        raise ValueError("solicitud no encontrada")
    if sol.estado != "BORRADOR":
        raise ValueError("solicitud no confirmable")
    if sol.version != version:
        raise ValueError("versión obsoleta")
    conv = get_active_open_convocatoria(db)
    if conv is None or sol.convocatoria_id != conv.id:
        raise ValueError("No hay una convocatoria activa y abierta.")
    requisitos = db.query(RequisitoDocumental).filter_by(
        convocatoria_id=sol.convocatoria_id, carrera_id=sol.carrera_id,
        tipo_ingresante=sol.tipo_ingresante, obligatorio=True).all()
    ids = {r.tipo_documento_id for r in requisitos}
    alumno = db.get(Alumno, sol.alumno_id)
    if alumno.discapacidad:
        cud = db.query(TipoDocumento).filter_by(codigo="cud").one_or_none()
        if cud is None:
            raise ValueError("El certificado CUD no está configurado. Contactá a la Facultad.")
        ids.add(cud.id)
    cargados = {d.tipo_documento_id for d in db.query(Documento).filter_by(
        solicitud_id=sol.id).all() if d.estado not in ("PENDIENTE", "REEMPLAZADO")}
    if ids - cargados:
        raise ValueError(f"requisitos pendientes: {sorted(ids - cargados)}")
    if sol.bloque_id is None:
        raise ValueError("Seleccioná un bloque antes de confirmar.")
    block = db.execute(select(Bloque).where(Bloque.id == sol.bloque_id)
                       .with_for_update()).scalar_one_or_none()
    if block is None or not block.activo or block.convocatoria_id != conv.id or block.carrera_id != sol.carrera_id:
        raise ValueError("El bloque no está disponible para la carrera y convocatoria.")
    if available_capacity(db, block.id) <= 0:
        publicar_evento(db, sol.id, "BLOQUE_SIN_CUPO",
                        {"bloque_nuevo": block.nombre, "motivo": "Sin cupo"},
                        on_enqueue=encolar_notificacion)
        raise ValueError("El bloque no tiene cupos disponibles.")
    sol.numero = _siguiente_numero(db, conv.anio, conv.id)
    sol = registrar_transicion(db, sol, "RECIBIDA", "alumno", commit=False)
    db.commit()
    publicar_evento(
        db, sol.id, "DOCUMENTACION_RECIBIDA",
        {"bloque_nuevo": block.nombre if block else ""},
        on_enqueue=encolar_notificacion,
    )
    if on_confirm is not None:
        try:
            on_confirm(sol.id)
        except Exception:
            # La presentación ya quedó persistida: un fallo del broker
            # no debe devolver 500 ni invitar a reintentar el confirmar.
            logger.exception("no se pudo encolar la validación de %s", sol.id)
    return sol

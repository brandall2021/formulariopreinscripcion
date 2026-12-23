from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auditorias.models import Observacion
from app.auth.deps import get_current_claims, require_roles
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.documentos.models import Documento, DocumentoVersion
from app.documentos.router import get_store
from app.historial.models import HistorialEstado
from app.historial.service import HistorialEventoPublico
from app.historial.service import eventos as eventos_historial
from app.infra.config import get_settings
from app.infra.db import get_db
from app.infra.storage import ObjectStore
from app.notificaciones.models import Notificacion
from app.notificaciones.events import encolar_notificacion
from app.solicitudes import service
from app.solicitudes.models import Solicitud
from app.solicitudes.pdf import generar_comprobante_pdf, generar_constancia_pdf
from app.solicitudes.schemas import BloqueSeleccionIn, ConfirmacionOut, SolicitudOut
from app.solicitudes.service import registrar_transicion
from worker.tasks import validar_documentos_solicitud

router = APIRouter(prefix="/solicitudes", tags=["solicitudes"])

class SolicitudIn(BaseModel):
    model_config = {"extra": "forbid"}
    apellido: str
    nombres: str
    dni: str
    email: EmailStr
    celular: str
    fecha_nacimiento: date | None = None
    domicilio: str | None = Field(default=None, max_length=300)
    discapacidad: bool = False
    acepta_declaracion: bool = False
    carrera_id: int
    tipo_ingresante: str

class ConfirmarIn(BaseModel):
    version: int

class ReenviarIn(BaseModel):
    version: int


def _registrar_cambio_datos(db: Session, solicitud: Solicitud, actor: str) -> None:
    db.add(HistorialEstado(
        solicitud_id=solicitud.id,
        estado_anterior=solicitud.estado,
        estado_nuevo=solicitud.estado,
        actor=actor,
    ))


def _solicitud_response(db: Session, sol: Solicitud) -> dict:
    bloque, horarios = service.bloque_detalle(db, sol)
    alumno = db.get(Alumno, sol.alumno_id)
    return {
        "id": sol.id, "numero": sol.numero, "dni": sol.dni,
        "tipo_ingresante": sol.tipo_ingresante, "estado": sol.estado,
        "version": sol.version, "created_at": sol.created_at,
        "updated_at": sol.updated_at, "convocatoria_id": sol.convocatoria_id,
        "carrera_id": sol.carrera_id, "bloque_id": sol.bloque_id,
        "bloque": bloque, "horarios": horarios,
        "apellido": alumno.apellido if alumno else None,
        "nombres": alumno.nombres if alumno else None,
        "email": alumno.email if alumno else None,
        "celular": alumno.celular if alumno else None,
        "fecha_nacimiento": alumno.fecha_nacimiento if alumno else None,
        "domicilio": alumno.domicilio if alumno else None,
        "discapacidad": bool(alumno.discapacidad) if alumno else False,
        "acepta_declaracion": sol.declaracion_aceptada_en is not None,
    }

@router.post("", response_model=SolicitudOut)
def crear(data: SolicitudIn, db: Session = Depends(get_db), claims: dict = Depends(require_roles("alumno"))):
    if not data.acepta_declaracion:
        raise HTTPException(422, "Aceptá las reglas y la declaración de autenticidad para continuar.")
    carrera = db.get(Carrera, data.carrera_id)
    if carrera is None or not carrera.activa:
        raise HTTPException(422, "Seleccioná una carrera válida.")
    if data.fecha_nacimiento and data.fecha_nacimiento > date.today():
        raise HTTPException(422, "La fecha de nacimiento no puede ser futura.")
    payload = data.model_dump(mode="json")
    payload['declaracion_aceptada_en'] = datetime.utcnow()
    payload["email"] = claims.get("sub", str(data.email))
    convocatoria = service.get_active_open_convocatoria(db)
    existing = None
    if convocatoria is not None:
        existing = (db.query(Solicitud).join(Alumno)
                    .filter(Solicitud.convocatoria_id == convocatoria.id,
                            Solicitud.estado == "BORRADOR",
                            Solicitud.carrera_id == data.carrera_id,
                            Solicitud.tipo_ingresante == data.tipo_ingresante,
                            Alumno.email == payload["email"].strip().lower())
                    .first())
    if existing is not None:
        alumno = db.get(Alumno, existing.alumno_id)
        if alumno is not None:
            anterior = {
                campo: getattr(alumno, campo)
                for campo in ("apellido", "nombres", "dni", "fecha_nacimiento",
                              "domicilio", "discapacidad", "celular")
            }
            for campo in ("apellido", "nombres", "dni", "fecha_nacimiento", "domicilio", "discapacidad", "celular"):
                if payload.get(campo) is not None:
                    setattr(alumno, campo, payload[campo])
            if any(getattr(alumno, campo) != valor for campo, valor in anterior.items()):
                _registrar_cambio_datos(db, existing, "alumno")
            existing.dni = payload["dni"]
            existing.declaracion_aceptada_en = payload["declaracion_aceptada_en"]
            db.commit()
            return _solicitud_response(db, existing)
    try:
        return _solicitud_response(
            db, service.crear_borrador(db, payload["email"], payload)
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except IntegrityError as exc:
        db.rollback()
        if getattr(getattr(exc.orig, "diag", None), "constraint_name", None) != "solicitudes_convocatoria_id_dni_key":
            raise
        email = payload["email"].strip().lower()
        convocatoria = service.get_active_open_convocatoria(db)
        if convocatoria is None:
            raise HTTPException(422, "No hay una convocatoria activa y abierta.") from exc
        existente = (db.query(Solicitud).join(Alumno)
                     .filter(Solicitud.convocatoria_id == convocatoria.id,
                             Alumno.email == email,
                              Solicitud.dni == Alumno.dni).first())
        if (existente is not None and existente.carrera_id == data.carrera_id
                and existente.tipo_ingresante == data.tipo_ingresante):
            if existente.estado == "BORRADOR":
                alumno = db.get(Alumno, existente.alumno_id)
                anterior = {
                    campo: getattr(alumno, campo)
                    for campo in ("apellido", "nombres", "fecha_nacimiento",
                                  "domicilio", "discapacidad", "celular")
                }
                for campo in ("apellido", "nombres", "fecha_nacimiento", "domicilio", "discapacidad", "celular"):
                    if payload.get(campo) is not None:
                        setattr(alumno, campo, payload[campo])
                if any(getattr(alumno, campo) != valor for campo, valor in anterior.items()):
                    _registrar_cambio_datos(db, existente, "alumno")
                if existente.declaracion_aceptada_en is None:
                    existente.declaracion_aceptada_en = payload["declaracion_aceptada_en"]
                db.commit()
            return _solicitud_response(db, existente)
        raise HTTPException(409, "Ya existe una preinscripción para ese DNI en esta convocatoria. "
                                 "Si necesitás modificarla, contactá a la Facultad.") from exc

@router.get("/mia", response_model=SolicitudOut)
def mia(db: Session = Depends(get_db), claims: dict = Depends(require_roles("alumno"))):
    email = claims.get("sub")
    sol = (db.query(Solicitud).join(Alumno)
           .filter(Alumno.email == email).order_by(Solicitud.id.desc()).first())
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    return _solicitud_response(db, sol)

def _assert_solicitud_access(sol: Solicitud, claims: dict, db: Session) -> None:
    rol = claims.get("rol", "alumno")
    if rol in ("admin", "auditor"):
        return
    email = claims.get("sub")
    alumno = db.get(Alumno, sol.alumno_id)
    if alumno is None or alumno.email != email:
        raise HTTPException(403, "acceso denegado")


@router.get("/{solicitud_id}", response_model=SolicitudOut)
def obtener(solicitud_id: int, db: Session = Depends(get_db), claims: dict = Depends(get_current_claims)):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    _assert_solicitud_access(sol, claims, db)
    return _solicitud_response(db, sol)

@router.post("/{solicitud_id}/confirmar", response_model=ConfirmacionOut)
def confirmar(solicitud_id: int, data: ConfirmarIn, db: Session = Depends(get_db), claims: dict = Depends(require_roles("alumno"))):
    sol_pre = db.get(Solicitud, solicitud_id)
    if sol_pre is None:
        raise HTTPException(404, "solicitud no encontrada")
    _assert_solicitud_access(sol_pre, claims, db)
    try:
        sol = service.confirmar(db, solicitud_id, data.version,
                                on_confirm=validar_documentos_solicitud.delay)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    bloque, horarios = service.bloque_detalle(db, sol)
    return {"numero": sol.numero, "fecha": sol.updated_at,
            "estado": sol.estado, "comprobante": f"Recibido {sol.numero}",
            "bloque": bloque, "horarios": horarios}

@router.put("/{solicitud_id}/bloque", response_model=SolicitudOut)
def seleccionar_bloque(solicitud_id: int, data: BloqueSeleccionIn,
                       db: Session = Depends(get_db),
                       claims: dict = Depends(require_roles("alumno"))):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    _assert_solicitud_access(sol, claims, db)
    try:
        return _solicitud_response(
            db, service.seleccionar_bloque(db, solicitud_id, data.bloque_id)
        )
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc

@router.get("/{solicitud_id}/documentos-observados")
def documentos_observados(solicitud_id: int, db: Session = Depends(get_db), claims: dict = Depends(get_current_claims)):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    _assert_solicitud_access(sol, claims, db)
    filas = (db.query(Observacion, Documento)
             .join(Documento, Observacion.documento_id == Documento.id)
             .filter(Documento.solicitud_id == solicitud_id,
                     Observacion.resuelta_en.is_(None)).all())
    return [{"documento_id": doc.id, "tipo_documento_id": doc.tipo_documento_id,
             "motivo": obs.motivo} for obs, doc in filas]

@router.get("/{solicitud_id}/carga")
def contexto_carga(solicitud_id: int, db: Session = Depends(get_db),
                   store: ObjectStore = Depends(get_store),
                   claims: dict = Depends(require_roles("alumno"))):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "Solicitud no encontrada.")
    _assert_solicitud_access(sol, claims, db)
    alumno = db.get(Alumno, sol.alumno_id)
    observaciones = documentos_observados(solicitud_id, db, claims)
    filas = (db.query(Documento, DocumentoVersion, TipoDocumento)
             .join(TipoDocumento, Documento.tipo_documento_id == TipoDocumento.id)
              .join(DocumentoVersion, (Documento.id == DocumentoVersion.documento_id)
                    & (Documento.version == DocumentoVersion.numero))
              .filter(Documento.solicitud_id == solicitud_id,
                      Documento.estado != "REEMPLAZADO")
              .order_by(TipoDocumento.nombre.asc(), Documento.orden.asc(),
                        Documento.id.asc()).all())
    cargados = sorted({doc.tipo_documento_id for doc, version, _ in filas
                       if doc.estado == "RECIBIDO" and store.exists(version.object_key)})
    archivos = [{"documento_id": doc.id, "tipo_documento_id": doc.tipo_documento_id,
                 "orden": doc.orden, "version": version.numero, "estado": doc.estado,
                 "nombre": tipo.nombre, "mime": version.mime}
                for doc, version, tipo in filas]
    return {"convocatoria_id": sol.convocatoria_id, "carrera_id": sol.carrera_id,
            "tipo_ingresante": sol.tipo_ingresante, "estado": sol.estado,
            "discapacidad": alumno.discapacidad, "version": sol.version,
            "cargados": cargados, "archivos": archivos,
            "observaciones": observaciones}


@router.post("/{solicitud_id}/reenviar")
def reenviar(solicitud_id: int, payload: ReenviarIn, db: Session = Depends(get_db), claims: dict = Depends(require_roles("alumno"))):
    sol = db.execute(select(Solicitud).where(
        Solicitud.id == solicitud_id).with_for_update()).scalar_one_or_none()
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    _assert_solicitud_access(sol, claims, db)
    if sol.version != payload.version:
        raise HTTPException(409, "versión obsoleta")
    if sol.estado != "PENDIENTE_ALUMNO":
        raise HTTPException(409, "La solicitud no está pendiente de corrección.")
    pendientes = (db.query(Observacion.id).join(Documento)
                  .filter(Documento.solicitud_id == solicitud_id,
                          Documento.estado != "REEMPLAZADO",
                          Documento.version_vigente_id.is_not(None),
                          Observacion.resuelta_en.is_(None)).first())
    if pendientes is not None:
        raise HTTPException(409, "Subí una nueva versión de cada documento observado antes de reenviar.")
    registrar_transicion(db, sol, "REENVIADA", claims.get("sub", "alumno"), commit=False)
    db.add(Notificacion(
        solicitud_id=solicitud_id, evento="REENVIADA", canal="email",
        destinatario="auditores@face.unt.edu.ar", estado="PENDIENTE",
        asunto="Reenvío de documentación – Preinscripción FACE",
        cuerpo=f"La solicitud {sol.numero} fue reenviada por el alumno.",
        idempotency_key=f"reenviada|{solicitud_id}|{sol.version}"))
    db.commit()
    validar_documentos_solicitud.delay(solicitud_id)
    encolar_notificacion(db.query(Notificacion).filter_by(
        idempotency_key=f"reenviada|{solicitud_id}|{sol.version}").one().id)
    return {"estado": sol.estado}


def _detalle_alumno(db: Session, sol: Solicitud) -> dict:
    alumno = db.get(Alumno, sol.alumno_id)
    conv = db.get(Convocatoria, sol.convocatoria_id)
    car = db.get(Carrera, sol.carrera_id)
    from app.catalogos.academic_models import Bloque, BloqueMateriaHorario, Materia
    bloque = db.get(Bloque, sol.bloque_id) if sol.bloque_id else None
    horarios = []
    if bloque:
        horarios = [{"materia": materia.nombre, "dia_semana": horario.dia_semana,
                     "hora_inicio": horario.hora_inicio.isoformat(),
                     "hora_fin": horario.hora_fin.isoformat()}
                    for horario, materia in db.query(BloqueMateriaHorario, Materia)
                    .join(Materia, Materia.id == BloqueMateriaHorario.materia_id)
                    .filter(BloqueMateriaHorario.bloque_id == bloque.id).all()]
    filas = (db.query(Documento, DocumentoVersion, TipoDocumento)
             .join(TipoDocumento, Documento.tipo_documento_id == TipoDocumento.id)
             .outerjoin(DocumentoVersion, Documento.version_vigente_id == DocumentoVersion.id)
             .filter(Documento.solicitud_id == sol.id,
                     Documento.estado != "REEMPLAZADO")
             .order_by(TipoDocumento.nombre.asc(), Documento.orden.asc(),
                       Documento.id.asc()).all())
    documentos = []
    for doc, version, tipo in filas:
        documentos.append({
            "documento_id": doc.id,
            "tipo_documento_id": doc.tipo_documento_id,
            "nombre": tipo.nombre,
            "orden": doc.orden,
            "estado": doc.estado,
            "version_vigente": version.numero if version else None,
            "object_key": version.object_key if version else None,
            "mime": version.mime if version else None,
        })
    return {
        "solicitud": {
            "id": sol.id,
            "numero": sol.numero,
            "estado": sol.estado,
            "tipo_ingresante": sol.tipo_ingresante,
            "convocatoria": conv.nombre if conv else None,
            "anio": conv.anio if conv else None,
            "carrera": car.nombre if car else None,
            "bloque": bloque.nombre if bloque else None,
            "horarios": horarios,
        },
        "alumno": {
            "apellido": alumno.apellido if alumno else None,
            "nombres": alumno.nombres if alumno else None,
            "dni": alumno.dni if alumno else sol.dni,
            "email": alumno.email if alumno else None,
            "celular": alumno.celular if alumno else None,
        },
        "documentos": documentos,
    }


@router.get("/{solicitud_id}/detalle-alumno")
def detalle_alumno(solicitud_id: int, db: Session = Depends(get_db), claims: dict = Depends(require_roles("alumno"))):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "Solicitud no encontrada.")
    _assert_solicitud_access(sol, claims, db)
    return _detalle_alumno(db, sol)


@router.get("/{solicitud_id}/historial", response_model=list[HistorialEventoPublico])
def historial(solicitud_id: int, db: Session = Depends(get_db),
              claims: dict = Depends(get_current_claims)):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "Solicitud no encontrada.")
    _assert_solicitud_access(sol, claims, db)
    publico = claims.get("rol", "alumno") not in ("admin", "auditor")
    return eventos_historial(db, solicitud_id, publico=publico)


@router.get("/{solicitud_id}/comprobante")
def comprobante(solicitud_id: int, db: Session = Depends(get_db),
                claims: dict = Depends(require_roles("alumno"))):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "Solicitud no encontrada.")
    _assert_solicitud_access(sol, claims, db)
    if sol.estado == "BORRADOR":
        raise HTTPException(409, "Confirmá la preinscripción para descargar el comprobante.")
    detalle = _detalle_alumno(db, sol)
    base = get_settings().app_base_url.rstrip("/")
    presentada = (db.query(HistorialEstado.fecha)
                  .filter(HistorialEstado.solicitud_id == sol.id,
                          HistorialEstado.estado_nuevo == "RECIBIDA")
                  .order_by(HistorialEstado.fecha.asc()).first())
    fecha_presentacion = presentada[0] if presentada else sol.created_at
    pdf = generar_comprobante_pdf(detalle, f"{base}/consulta", fecha_presentacion)
    filename = f"comprobante-{sol.numero or sol.id}.pdf"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )


@router.get("/{solicitud_id}/constancia")
def constancia(solicitud_id: int, db: Session = Depends(get_db),
               claims: dict = Depends(require_roles("alumno", "admin", "auditor"))):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "Solicitud no encontrada.")
    _assert_solicitud_access(sol, claims, db)
    if sol.estado not in {"DOCUMENTACION_APROBADA", "FINALIZADA"}:
        raise HTTPException(409, "La constancia está disponible cuando la documentación fue aprobada.")
    detalle = _detalle_alumno(db, sol)
    base = get_settings().app_base_url.rstrip("/")
    seguimiento_url = f"{base}/portal/seguimiento/{sol.id}"
    pdf = generar_constancia_pdf(detalle, seguimiento_url)
    filename = f"constancia-{sol.numero or sol.id}.pdf"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )

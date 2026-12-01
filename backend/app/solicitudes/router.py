from datetime import date, datetime
import io

import qrcode
from fastapi import APIRouter, Depends, HTTPException, Response
from fpdf import FPDF
from fpdf.enums import XPos, YPos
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
from app.infra.config import get_settings
from app.infra.db import get_db
from app.infra.storage import ObjectStore
from app.notificaciones.models import Notificacion
from app.solicitudes import service
from app.solicitudes.models import Solicitud
from app.solicitudes.schemas import ConfirmacionOut, SolicitudOut
from app.solicitudes.service import registrar_transicion
from worker.tasks import validar_documentos_solicitud

router = APIRouter(prefix="/solicitudes", tags=["solicitudes"])

class SolicitudIn(BaseModel):
    apellido: str
    nombres: str
    dni: str
    email: EmailStr
    celular: str
    fecha_nacimiento: date | None = None
    domicilio: str | None = Field(default=None, max_length=300)
    discapacidad: bool = False
    acepta_declaracion: bool = False
    convocatoria_id: int
    carrera_id: int
    tipo_ingresante: str

class ConfirmarIn(BaseModel):
    version: int

class ReenviarIn(BaseModel):
    version: int

@router.post("", response_model=SolicitudOut)
def crear(data: SolicitudIn, db: Session = Depends(get_db), claims: dict = Depends(require_roles("alumno"))):
    if not data.acepta_declaracion:
        raise HTTPException(422, "Aceptá las reglas y la declaración de autenticidad para continuar.")
    if db.get(Convocatoria, data.convocatoria_id) is None:
        raise HTTPException(422, "Seleccioná una convocatoria válida.")
    if db.get(Carrera, data.carrera_id) is None:
        raise HTTPException(422, "Seleccioná una carrera válida.")
    if data.fecha_nacimiento and data.fecha_nacimiento > date.today():
        raise HTTPException(422, "La fecha de nacimiento no puede ser futura.")
    payload = data.model_dump(mode="json")
    payload['declaracion_aceptada_en'] = datetime.utcnow()
    payload["email"] = claims.get("sub", str(data.email))
    try:
        return service.crear_borrador(db, payload["email"], payload)
    except IntegrityError as exc:
        db.rollback()
        if getattr(getattr(exc.orig, "diag", None), "constraint_name", None) != "solicitudes_convocatoria_id_dni_key":
            raise
        email = payload["email"].strip().lower()
        existente = (db.query(Solicitud).join(Alumno)
                     .filter(Solicitud.convocatoria_id == data.convocatoria_id,
                             Alumno.email == email,
                             Solicitud.dni == Alumno.dni).first())
        if (existente is not None and existente.carrera_id == data.carrera_id
                and existente.tipo_ingresante == data.tipo_ingresante):
            if existente.estado == "BORRADOR":
                alumno = db.get(Alumno, existente.alumno_id)
                for campo in ("fecha_nacimiento", "domicilio", "discapacidad"):
                    if payload.get(campo) is not None:
                        setattr(alumno, campo, payload[campo])
                if existente.declaracion_aceptada_en is None:
                    existente.declaracion_aceptada_en = payload["declaracion_aceptada_en"]
                db.commit()
            return existente
        raise HTTPException(409, "Ya existe una preinscripción para ese DNI en esta convocatoria. "
                                 "Si necesitás modificarla, contactá a la Facultad.") from exc

@router.get("/mia", response_model=SolicitudOut)
def mia(db: Session = Depends(get_db), claims: dict = Depends(require_roles("alumno"))):
    email = claims.get("sub")
    sol = (db.query(Solicitud).join(Alumno)
           .filter(Alumno.email == email).order_by(Solicitud.id.desc()).first())
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    return sol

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
    return sol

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
    return {"numero": sol.numero, "fecha": sol.updated_at,
            "estado": sol.estado, "comprobante": f"Recibido {sol.numero}"}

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
    filas = (db.query(Documento, DocumentoVersion)
             .join(DocumentoVersion, (Documento.id == DocumentoVersion.documento_id)
                   & (Documento.version == DocumentoVersion.numero))
             .filter(Documento.solicitud_id == solicitud_id).all())
    cargados = [doc.tipo_documento_id for doc, version in filas
                if doc.estado in ("RECIBIDO", "REEMPLAZADO") and store.exists(version.object_key)]
    return {"convocatoria_id": sol.convocatoria_id, "carrera_id": sol.carrera_id,
            "tipo_ingresante": sol.tipo_ingresante, "estado": sol.estado,
            "discapacidad": alumno.discapacidad, "version": sol.version, "cargados": cargados, "observaciones": observaciones}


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
    from worker.tasks import enviar_notificacion
    enviar_notificacion.delay(db.query(Notificacion).filter_by(
        idempotency_key=f"reenviada|{solicitud_id}|{sol.version}").one().id)
    return {"estado": sol.estado}


def _detalle_alumno(db: Session, sol: Solicitud) -> dict:
    alumno = db.get(Alumno, sol.alumno_id)
    conv = db.get(Convocatoria, sol.convocatoria_id)
    car = db.get(Carrera, sol.carrera_id)
    filas = (db.query(Documento, DocumentoVersion, TipoDocumento)
             .join(TipoDocumento, Documento.tipo_documento_id == TipoDocumento.id)
             .outerjoin(DocumentoVersion, Documento.version_vigente_id == DocumentoVersion.id)
             .filter(Documento.solicitud_id == sol.id)
             .order_by(TipoDocumento.nombre.asc(), Documento.id.asc()).all())
    documentos = []
    for doc, version, tipo in filas:
        documentos.append({
            "documento_id": doc.id,
            "tipo_documento_id": doc.tipo_documento_id,
            "nombre": tipo.nombre,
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


def _generar_constancia_pdf(detalle: dict, seguimiento_url: str) -> bytes:
    sol = detalle["solicitud"]
    alumno = detalle["alumno"]
    qr_img = qrcode.make(seguimiento_url)
    qr_buf = io.BytesIO()
    qr_img.save(qr_buf, format="PNG")
    qr_buf.seek(0)

    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(0, 10, "Constancia de Preinscripción", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 11)
    pdf.cell(0, 8, "Facultad de Ciencias Económicas - UNT", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(2)
    campos = [
        ("Número de solicitud", sol.get("numero") or "-"),
        ("Estado", sol.get("estado") or "-"),
        ("Apellido y nombres", f"{alumno.get('apellido', '')}, {alumno.get('nombres', '')}".strip(", ")),
        ("DNI", alumno.get("dni") or "-"),
        ("Email", alumno.get("email") or "-"),
        ("Carrera", sol.get("carrera") or "-"),
        ("Convocatoria", f"{sol.get('convocatoria') or '-'} ({sol.get('anio') or '-'})"),
        ("Tipo de ingresante", sol.get("tipo_ingresante") or "-"),
        ("Fecha de emisión", datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")),
    ]
    label_w = 55
    value_w = pdf.epw - label_w
    for label, value in campos:
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Helvetica", "B", 10)
        pdf.cell(label_w, 7, f"{label}:", border=0)
        pdf.set_font("Helvetica", "", 10)
        pdf.multi_cell(value_w, 7, str(value), border=0, new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.ln(2)
    pdf.set_font("Helvetica", "B", 11)
    pdf.cell(0, 8, "Documentos", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 9)
    for doc in detalle.get("documentos", []):
        nombre = doc.get("nombre") or "Documento"
        estado = doc.get("estado") or "-"
        version = doc.get("version_vigente")
        vtxt = f"v{version}" if version else "sin versión"
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(pdf.epw, 6, f"- {nombre}: {estado} ({vtxt})", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.ln(4)
    y = pdf.get_y()
    if y > 230:
        pdf.add_page()
        y = pdf.get_y()
    pdf.image(qr_buf, x=pdf.l_margin, y=y, w=35)
    pdf.set_xy(pdf.l_margin + 40, y + 4)
    pdf.set_font("Helvetica", "", 9)
    pdf.multi_cell(pdf.epw - 40, 5, f"QR de seguimiento (requiere ingreso):\n{seguimiento_url}", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    return bytes(pdf.output())


@router.get("/{solicitud_id}/constancia")
def constancia(solicitud_id: int, db: Session = Depends(get_db), claims: dict = Depends(require_roles("alumno"))):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "Solicitud no encontrada.")
    _assert_solicitud_access(sol, claims, db)
    if sol.estado not in {"DOCUMENTACION_APROBADA", "FINALIZADA"}:
        raise HTTPException(409, "La constancia está disponible cuando la documentación fue aprobada.")
    detalle = _detalle_alumno(db, sol)
    base = get_settings().app_base_url.rstrip("/")
    seguimiento_url = f"{base}/portal/seguimiento/{sol.id}"
    pdf = _generar_constancia_pdf(detalle, seguimiento_url)
    filename = f"constancia-{sol.numero or sol.id}.pdf"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Cache-Control": "private, no-store",
            "Content-Disposition": f'attachment; filename="{filename}"',
        },
    )

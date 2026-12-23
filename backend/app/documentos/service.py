import hashlib
import re
from sqlalchemy.orm import Session
from app.auditorias.models import Observacion
from app.catalogos.models import TipoDocumento
from app.documentos.models import Documento, DocumentoVersion
from app.infra.db import SessionLocal
from app.solicitudes.models import Solicitud
from app.solicitudes.service import registrar_transicion
from app.notificaciones.events import encolar_notificacion, publicar_evento

EXTENSIONES = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png"}
MAX_ARCHIVOS_POR_REQUISITO = 3

def nombre_archivo(dni: str, codigo: str, extension: str, sufijo: str = "") -> str:
    dni = re.sub(r"[^0-9]", "", dni) or "sin-dni"
    codigo = re.sub(r"[^a-z0-9]+", "-", codigo.lower()).strip("-") or "documento"
    return f"{dni}-{codigo}{sufijo}.{extension}"


def _archivos_activos(db: Session, solicitud_id: int,
                      tipo_documento_id: int) -> list[Documento]:
    return (db.query(Documento)
            .filter(Documento.solicitud_id == solicitud_id,
                    Documento.tipo_documento_id == tipo_documento_id,
                    Documento.estado != "REEMPLAZADO")
            .order_by(Documento.orden.asc(), Documento.id.asc()).all())


def registrar_documento(db: Session, solicitud_id: int, tipo_documento_id: int,
                        filename: str, content_type: str, size: int, checksum: str,
                        creado_por: str, store, *, contenido: bytes | None = None,
                        orden: int | None = None) -> Documento:
    td = db.get(TipoDocumento, tipo_documento_id)
    if td is None:
        raise ValueError('tipo de documento inválido')
    if content_type not in EXTENSIONES:
        raise ValueError("formato no permitido")
    if size > td.tamano_maximo_bytes:
        raise ValueError("archivo demasiado grande")
    activos = _archivos_activos(db, solicitud_id, tipo_documento_id)
    if orden is not None:
        if not 1 <= orden <= MAX_ARCHIVOS_POR_REQUISITO:
            raise ValueError("máximo 3 archivos por requisito")
        doc = next((d for d in activos if d.orden == orden), None)
    else:
        # Sin orden explícito: si hay un archivo observado se versiona ese
        # (subsanación); si no, se ocupa el siguiente slot libre.
        doc = next((d for d in activos if d.estado in ("OBSERVADO", "RECHAZADO")), None)
        if doc is None:
            if len(activos) >= MAX_ARCHIVOS_POR_REQUISITO:
                raise ValueError("máximo 3 archivos por requisito")
            ocupados = {d.orden for d in activos}
            orden = next(i for i in range(1, MAX_ARCHIVOS_POR_REQUISITO + 1)
                         if i not in ocupados)
    if doc is None:
        # El modelo inicializa version en 1; empezamos en 0 para que la
        # primera versión cargada sea v1.
        doc = Documento(solicitud_id=solicitud_id, tipo_documento_id=tipo_documento_id,
                        orden=orden, estado="RECIBIDO", version=0)
        db.add(doc)
        db.flush()
    numero = doc.version + 1
    solicitud = db.get(Solicitud, solicitud_id)
    nombre = nombre_archivo(solicitud.dni, td.codigo, EXTENSIONES[content_type])
    key = f"solicitudes/{solicitud_id}/{td.id}/{doc.id}/v{numero}/{nombre}"
    if contenido is not None:
        store.put_bytes(key, contenido)
    db.add(DocumentoVersion(documento_id=doc.id, numero=numero, object_key=key,
                            mime=content_type, bytes=size, checksum=checksum,
                            creado_por=creado_por))
    doc.estado = "RECIBIDO"
    doc.version = numero
    doc.version_vigente_id = None
    db.commit()
    publicar_evento(
        db, solicitud_id, "DOCUMENTACION_RECIBIDA",
        {"documento_id": doc.id, "documento": td.nombre, "version": numero},
        on_enqueue=encolar_notificacion,
    )
    return doc


def quitar_documento(db: Session, documento_id: int) -> Documento:
    doc = db.get(Documento, documento_id)
    if doc is None:
        raise ValueError("documento no encontrado")
    if doc.estado == "REEMPLAZADO":
        raise ValueError("el documento ya fue quitado")
    pendiente = (db.query(Observacion.id)
                 .filter(Observacion.documento_id == documento_id,
                         Observacion.resuelta_en.is_(None)).first())
    if pendiente is not None:
        raise ValueError("no se puede quitar un documento con observaciones pendientes")
    doc.estado = "REEMPLAZADO"
    db.commit()
    return doc

def validar_version(db: Session, version_id: int, store) -> DocumentoVersion:
    version = db.get(DocumentoVersion, version_id)
    data = store.get_bytes(version.object_key)
    if hashlib.sha256(data).hexdigest() != version.checksum:
        raise ValueError("checksum no coincide")
    if len(data) != version.bytes:
        raise ValueError("tamaño no coincide")
    doc = db.get(Documento, version.documento_id)
    doc.estado = "EN_REVISION"
    doc.version_vigente_id = version.id
    db.commit()
    return version

def validar_documentos_solicitud(solicitud_id: int) -> None:
    with SessionLocal() as db:
        from app.infra.config import get_settings
        from app.infra.storage import ObjectStore
        store = ObjectStore(get_settings())
        sol = db.get(Solicitud, solicitud_id)
        if sol.estado == "RECIBIDA":
            registrar_transicion(db, sol, "EN_VALIDACION", "worker")
        documentos = db.query(Documento).filter_by(solicitud_id=solicitud_id).all()
        for doc in documentos:
            # Solo se valida la versión nueva de un documento reenviado. Los
            # documentos ya aprobados conservan su versión vigente, y los
            # quitados por el alumno no vuelven a la cola de revisión.
            if doc.estado == "REEMPLAZADO" or doc.version_vigente_id is not None:
                continue
            version = db.query(DocumentoVersion).filter_by(
                documento_id=doc.id, numero=doc.version).one()
            validar_version(db, version.id, store)
        if sol.estado == "EN_VALIDACION":
            registrar_transicion(db, sol, "EN_AUDITORIA", "worker")
        elif sol.estado == "REENVIADA":
            registrar_transicion(db, sol, "EN_REAUDITORIA", "worker")

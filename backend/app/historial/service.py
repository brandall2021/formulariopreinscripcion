from datetime import datetime

from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.admin_ops.models import AuditoriaOperacion, TransferenciaBloque
from app.auditorias.models import Auditoria, Observacion
from app.documentos.models import Documento, DocumentoVersion
from app.historial.models import HistorialEstado
from app.notificaciones.models import Notificacion
from app.solicitudes.models import Solicitud
from app.catalogos.models import TipoDocumento


class HistorialEventoPublico(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: int
    tipo: str
    estado_anterior: str | None = None
    estado_nuevo: str
    etiqueta: str
    descripcion: str | None = None
    fecha: datetime
    motivo: str | None = None
    actor: str

ETIQUETAS = {
    "BORRADOR": "Borrador",
    "RECIBIDA": "Solicitud recibida",
    "EN_VALIDACION": "Validación de archivos",
    "EN_AUDITORIA": "Auditoría documental",
    "OBSERVADA": "Documentación observada",
    "PENDIENTE_ALUMNO": "Corrección pendiente",
    "REENVIADA": "Documentación reenviada",
    "EN_REAUDITORIA": "Nueva auditoría",
    "DOCUMENTACION_APROBADA": "Documentación aprobada",
    "FINALIZADA": "Trámite finalizado",
    "RECHAZADA": "Solicitud rechazada",
}

DESCRIPCIONES = {
    "RECIBIDA": "Recibimos la preinscripción y la documentación.",
    "EN_VALIDACION": "Se verifican formato y legibilidad de los archivos.",
    "EN_AUDITORIA": "El equipo de admisión revisa la documentación.",
    "OBSERVADA": "Se detectaron observaciones en la documentación.",
    "PENDIENTE_ALUMNO": "La solicitud espera la corrección del alumno.",
    "REENVIADA": "El alumno volvió a enviar la documentación corregida.",
    "EN_REAUDITORIA": "El equipo de admisión revisa la nueva versión.",
    "DOCUMENTACION_APROBADA": "La documentación quedó aprobada.",
    "FINALIZADA": "El trámite de preinscripción finalizó.",
    "RECHAZADA": "La solicitud fue rechazada.",
}

TIPO_ETIQUETAS = {
    "CREACION_SOLICITUD": "Solicitud creada",
    "CAMBIO_DATOS": "Datos actualizados",
    "CAMBIO_BLOQUE": "Bloque actualizado",
    "DOCUMENTO_SUBIDO": "Documento subido",
    "OBSERVACION": "Observación de documentación",
    "CORRECCION": "Corrección enviada",
    "DECISION": "Estado actualizado",
    "NOTIFICACION": "Notificación enviada",
}


def _actor_publico(actor: str) -> str:
    if "@" in (actor or ""):
        return "Equipo de admisión"
    if (actor or "").startswith(("auditor:", "admin:", "worker")):
        return "Equipo de admisión" if not actor.startswith("worker") else "Sistema"
    if actor == "alumno":
        return "Alumno"
    if actor == "sistema":
        return "Sistema"
    return actor or "Sistema"


def eventos(db: Session, solicitud_id: int, publico: bool = False) -> list[dict]:
    solicitud = db.get(Solicitud, solicitud_id)
    if solicitud is None:
        return []

    filas: list[tuple[datetime, int, dict]] = []
    filas.append((
        solicitud.created_at,
        solicitud.id,
        _evento(
            "CREACION_SOLICITUD",
            solicitud.created_at,
            descripcion="Se creó la solicitud de preinscripción.",
        ),
    ))

    estados = (db.query(HistorialEstado)
               .filter(HistorialEstado.solicitud_id == solicitud_id)
               .all())
    for fila in estados:
        filas.append((fila.fecha, fila.id, _serializar(fila, publico)))

    transferencias = (db.query(TransferenciaBloque)
                      .filter(TransferenciaBloque.solicitud_id == solicitud_id)
                      .all())
    for transferencia in transferencias:
        filas.append((
            transferencia.created_at,
            transferencia.id,
            _evento(
                "CAMBIO_BLOQUE",
                transferencia.created_at,
                motivo=transferencia.motivo if publico else transferencia.motivo,
                actor="Equipo de admisión",
                descripcion="Se actualizó administrativamente el bloque de la solicitud.",
            ),
        ))

    documentos = (db.query(Documento, TipoDocumento.nombre)
                  .join(TipoDocumento, TipoDocumento.id == Documento.tipo_documento_id)
                  .filter(Documento.solicitud_id == solicitud_id)
                  .all())
    for documento, nombre in documentos:
        versiones = (db.query(DocumentoVersion)
                     .filter(DocumentoVersion.documento_id == documento.id)
                     .all())
        for version in versiones:
            tipo = "CORRECCION" if version.numero > 1 else "DOCUMENTO_SUBIDO"
            texto = "Se envió una corrección de documentación." if version.numero > 1 \
                else "Se subió documentación."
            filas.append((
                version.creado_en,
                version.id,
                _evento(tipo, version.creado_en, descripcion=f"{texto} Documento: {nombre}.",
                        actor="Alumno"),
            ))
        if not versiones and documento.updated_at:
            filas.append((
                documento.updated_at,
                documento.id,
                _evento("DOCUMENTO_SUBIDO", documento.updated_at,
                        descripcion=f"Se subió documentación. Documento: {nombre}.",
                        actor="Alumno"),
            ))

    observaciones = (db.query(Observacion, Auditoria.fecha, TipoDocumento.nombre)
                     .join(Auditoria, Auditoria.id == Observacion.auditoria_id)
                     .join(Documento, Documento.id == Observacion.documento_id)
                     .join(TipoDocumento, TipoDocumento.id == Documento.tipo_documento_id)
                     .filter(Documento.solicitud_id == solicitud_id)
                     .all())
    for observacion, fecha, nombre in observaciones:
        filas.append((
            fecha,
            observacion.id,
            _evento(
                "OBSERVACION",
                fecha,
                motivo=observacion.motivo,
                actor="Equipo de admisión",
                descripcion=f"Observación sobre el documento {nombre}.",
            ),
        ))

    # Administrative audit rows are intentionally projected to a small public
    # vocabulary.  Snapshots, actor ids, IPs and internal notes never leave
    # this service.
    auditorias = (db.query(AuditoriaOperacion)
                  .filter(AuditoriaOperacion.entidad == "solicitud",
                          AuditoriaOperacion.entidad_id == solicitud_id,
                          AuditoriaOperacion.accion != "TRANSFERENCIA_BLOQUE")
                  .all())
    for auditoria in auditorias:
        filas.append((
            auditoria.created_at,
            auditoria.id,
            _evento("CAMBIO_DATOS", auditoria.created_at,
                    actor="Equipo de admisión",
                    descripcion="Se actualizaron datos de la solicitud."),
        ))
    cambios_alumno = (db.query(AuditoriaOperacion)
                      .filter(AuditoriaOperacion.entidad == "alumno",
                              AuditoriaOperacion.entidad_id == solicitud.alumno_id)
                      .filter(AuditoriaOperacion.accion == "ACTUALIZAR_ALUMNO")
                      .all())
    for auditoria in cambios_alumno:
        filas.append((
            auditoria.created_at,
            auditoria.id,
            _evento("CAMBIO_DATOS", auditoria.created_at,
                    actor="Equipo de admisión",
                    descripcion="Se actualizaron datos personales."),
        ))

    notificaciones = (db.query(Notificacion)
                      .filter(Notificacion.solicitud_id == solicitud_id)
                      .all())
    for notificacion in notificaciones:
        estado = notificacion.estado
        etiqueta = {
            "PENDIENTE": "Notificación pendiente",
            "FALLIDA": "Notificación fallida",
            "ENVIADA": "Notificación enviada",
        }.get(estado, f"Notificación {estado.lower()}")
        filas.append((
            notificacion.created_at,
            notificacion.id,
            {
                **_evento(
                    "NOTIFICACION",
                    notificacion.created_at,
                    descripcion={
                        "PENDIENTE": "La notificación está pendiente de envío.",
                        "FALLIDA": "No se pudo enviar la notificación.",
                        "ENVIADA": "Se envió una notificación sobre la solicitud.",
                    }.get(estado, f"Estado de notificación: {estado}."),
                    actor="Sistema",
                ),
                "etiqueta": etiqueta,
            },
        ))

    filas.sort(key=lambda item: (item[0], item[1]))
    resultado = []
    for indice, (_, _, evento) in enumerate(filas, start=1):
        resultado.append({**evento, "id": indice})
    return resultado


def _serializar(fila: HistorialEstado, publico: bool) -> dict:
    cambio_datos = fila.estado_anterior == fila.estado_nuevo
    tipo = "CAMBIO_DATOS" if cambio_datos else "DECISION"
    return {
        "id": fila.id,
        "tipo": tipo,
        "estado_anterior": fila.estado_anterior,
        "estado_nuevo": fila.estado_nuevo,
        "etiqueta": TIPO_ETIQUETAS["CAMBIO_DATOS"] if cambio_datos
        else ETIQUETAS.get(fila.estado_nuevo, fila.estado_nuevo),
        "descripcion": "Se actualizaron datos personales." if cambio_datos
        else DESCRIPCIONES.get(fila.estado_nuevo),
        "fecha": fila.fecha,
        "motivo": fila.motivo if not publico else None,
        "actor": _actor_publico(fila.actor) if publico else fila.actor,
    }


def _evento(
    tipo: str,
    fecha: datetime,
    *,
    descripcion: str | None = None,
    motivo: str | None = None,
    actor: str = "Sistema",
) -> dict:
    return {
        "tipo": tipo,
        "estado_anterior": None,
        "estado_nuevo": tipo,
        "etiqueta": TIPO_ETIQUETAS[tipo],
        "descripcion": descripcion,
        "fecha": fecha,
        "motivo": motivo,
        "actor": actor,
    }

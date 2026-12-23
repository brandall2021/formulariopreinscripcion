import json
import logging
from datetime import datetime
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.auditorias.models import Auditoria, Observacion
from app.catalogos.models import TipoDocumento
from app.documentos.models import Documento
from app.solicitudes.models import Solicitud
from app.solicitudes.service import registrar_transicion
from app.admin_ops.audit import registrar_auditoria as registrar_auditoria_operacion, snapshot

logger = logging.getLogger(__name__)

def registrar_auditoria(db: Session, solicitud_id: int, auditor_id: int,
                        decisiones: list[dict], on_event=None) -> Auditoria:
    sol = db.execute(select(Solicitud).where(
        Solicitud.id == solicitud_id).with_for_update()).scalar_one_or_none()
    if sol is None:
        raise ValueError("solicitud no encontrada")
    if sol.estado not in ("EN_AUDITORIA", "EN_REAUDITORIA"):
        raise ValueError(f"estado no auditable: {sol.estado}")
    if not decisiones:
        raise ValueError("debe auditar al menos un documento")
    # Pre-validación completa: ninguna decisión muta estado hasta que todas
    # estén verificadas (un documento ajeno o un motivo ausente no dejan
    # filas ni estados a medio aplicar).
    vistos = set()
    for decision in decisiones:
        doc_id = decision.get("documento_id")
        doc = db.get(Documento, doc_id) if doc_id is not None else None
        if doc is None or doc.solicitud_id != solicitud_id:
            raise ValueError("el documento no pertenece a la solicitud")
        if doc.estado == "REEMPLAZADO":
            raise ValueError("el documento fue quitado por el alumno")
        if doc.id in vistos:
            raise ValueError("documento duplicado en la auditoría")
        vistos.add(doc.id)
        version = decision.get("version")
        if version != doc.version:
            raise ValueError(f"versión obsoleta para el documento {doc.id}")
        if doc.version_vigente_id is None:
            raise ValueError(f"documento {doc.id} sin versión vigente")
        resultado = decision.get("resultado")
        if resultado not in ("OBSERVADO", "APROBADO", "RECHAZADO"):
            raise ValueError(f"resultado inválido: {resultado}")
        if resultado in ("OBSERVADO", "RECHAZADO") and not (decision.get("motivo") or "").strip():
            raise ValueError("motivo obligatorio al observar o rechazar")
    esperados_query = db.query(Documento).filter(
        Documento.solicitud_id == solicitud_id,
        Documento.estado != "REEMPLAZADO")
    if sol.estado == "EN_REAUDITORIA":
        # En una reauditoría solo se revisan los documentos que el alumno
        # reenvió; los ya aprobados conservan su estado.
        esperados_query = esperados_query.filter(Documento.estado != "APROBADO")
    esperados = {doc.id for doc in esperados_query.all()}
    if vistos != esperados:
        if sol.estado == "EN_REAUDITORIA":
            raise ValueError("debe auditar todos los documentos pendientes de la solicitud")
        raise ValueError("debe auditar todos los documentos de la solicitud")
    audit = Auditoria(solicitud_id=solicitud_id, auditor_id=auditor_id,
                      resultado="APROBADO",
                      notas=json.dumps([
                          {"documento_id": d["documento_id"], "version": d["version"],
                           "resultado": d["resultado"], "motivo": d.get("motivo")}
                          for d in decisiones
                      ]))
    db.add(audit)
    db.flush()
    observados = []
    rechazados = []
    for decision in decisiones:
        doc = db.get(Documento, decision["documento_id"])
        resultado = decision["resultado"]
        if resultado == "RECHAZADO":
            doc.estado = "RECHAZADO"
            nombre = db.get(TipoDocumento, doc.tipo_documento_id).nombre
            rechazados.append({"documento_id": doc.id, "nombre": nombre,
                               "motivo": decision["motivo"].strip()})
        elif resultado == "OBSERVADO":
            motivo = decision["motivo"].strip()
            doc.estado = "OBSERVADO"
            db.add(Observacion(auditoria_id=audit.id, documento_id=doc.id,
                               motivo=motivo))
            nombre = db.get(TipoDocumento, doc.tipo_documento_id).nombre
            observados.append({"documento_id": doc.id, "nombre": nombre,
                               "motivo": motivo})
        else:
            doc.estado = "APROBADO"
            for obs in db.query(Observacion).filter_by(
                    documento_id=doc.id, resuelta_en=None).all():
                obs.resuelta_en = datetime.utcnow()
    def transicion_auditada(nuevo: str, motivo: str | None = None) -> None:
        anterior = snapshot(sol, ("id", "estado", "bloque_id", "version"))
        registrar_transicion(
            db, sol, nuevo, f"auditor:{auditor_id}", motivo, commit=False
        )
        registrar_auditoria_operacion(
            db, "solicitud", sol.id, f"AUDITORIA_{nuevo}", auditor_id, motivo,
            anterior, snapshot(sol, ("id", "estado", "bloque_id", "version")),
        )

    if rechazados:
        audit.resultado = "RECHAZADO"
        motivo = "; ".join(f"{doc['nombre']}: {doc['motivo']}" for doc in rechazados)
        transicion_auditada("RECHAZADA", motivo)
        eventos, datos = [("RECHAZADA", {"rechazados": rechazados})], {"rechazados": rechazados}
    elif observados:
        audit.resultado = "OBSERVADO"
        transicion_auditada("OBSERVADA")
        transicion_auditada("PENDIENTE_ALUMNO")
        eventos, datos = [
            ("OBSERVADA", {"observaciones": observados}),
        ], {"observaciones": observados}
    else:
        transicion_auditada("DOCUMENTACION_APROBADA")
        eventos, datos = [("DOCUMENTACION_APROBADA", {"numero": sol.numero})], {
            "numero": sol.numero
        }
    db.commit()
    if on_event is not None:
        for evento, evento_datos in eventos:
            try:
                on_event(evento, evento_datos)
            except Exception:
                logger.exception("no se pudo publicar %s para solicitud %s",
                                 evento, solicitud_id)
    return audit

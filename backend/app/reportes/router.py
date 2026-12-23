from datetime import date
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.auth.deps import require_roles
from app.catalogos.models import Carrera
from app.catalogos.academic_models import Bloque, BloqueCupoIncremento, BloqueMateriaHorario, Materia
from app.catalogos.academic_service import _OCCUPIED_STATES, effective_capacity
from app.documentos.models import Documento
from app.infra.db import get_db
from app.notificaciones.models import Notificacion
from app.solicitudes.models import Solicitud
from app.solicitudes.service import registrar_transicion
from app.solicitudes.state import InvalidTransition
from app.reportes.exporters import csv_bytes, filtered_rows, pdf_bytes, xlsx_bytes

router = APIRouter(prefix="/reportes", tags=["reportes"], dependencies=[Depends(require_roles("admin"))])


def _export_rows(
    db: Session,
    convocatoria_id: int | None = None,
    carrera_id: int | None = None,
    bloque_id: int | None = None,
    estado: str | None = None,
    desde: date | None = None,
    hasta: date | None = None,
):
    if desde and hasta and desde > hasta:
        raise HTTPException(422, "La fecha desde debe ser anterior o igual a la fecha hasta.")
    return filtered_rows(
        db, convocatoria_id=convocatoria_id, carrera_id=carrera_id,
        bloque_id=bloque_id, estado=estado, desde=desde, hasta=hasta,
    )


@router.get("/export.csv")
def exportar_csv(
    convocatoria_id: int | None = None, carrera_id: int | None = None,
    bloque_id: int | None = None, estado: str | None = None,
    desde: date | None = None, hasta: date | None = None,
    db: Session = Depends(get_db),
):
    return Response(csv_bytes(_export_rows(
        db, convocatoria_id, carrera_id, bloque_id, estado, desde, hasta,
    )), media_type="text/csv", headers={
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="exportacion-administrativa.csv"',
    })


@router.get("/export.xlsx")
def exportar_xlsx(
    convocatoria_id: int | None = None, carrera_id: int | None = None,
    bloque_id: int | None = None, estado: str | None = None,
    desde: date | None = None, hasta: date | None = None,
    db: Session = Depends(get_db),
):
    return Response(xlsx_bytes(_export_rows(
        db, convocatoria_id, carrera_id, bloque_id, estado, desde, hasta,
    )), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="exportacion-administrativa.xlsx"'})


@router.get("/export.pdf")
def exportar_pdf(
    convocatoria_id: int | None = None, carrera_id: int | None = None,
    bloque_id: int | None = None, estado: str | None = None,
    desde: date | None = None, hasta: date | None = None,
    db: Session = Depends(get_db),
):
    return Response(pdf_bytes(_export_rows(
        db, convocatoria_id, carrera_id, bloque_id, estado, desde, hasta,
    )), media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="exportacion-administrativa.pdf"'})


# Short aliases retained for clients that use the format as an endpoint suffix.
exportar_csv_alias = router.get("/solicitudes.csv")(exportar_csv)
exportar_xlsx_alias = router.get("/solicitudes.xlsx")(exportar_xlsx)
exportar_pdf_alias = router.get("/solicitudes.pdf")(exportar_pdf)

@router.get("/resumen")
def resumen(db: Session = Depends(get_db)):
    filas = db.query(Solicitud.estado, func.count(Solicitud.id)).group_by(Solicitud.estado).all()
    por_estado = {estado: total for estado, total in filas}
    por_carrera = [
        {"carrera": nombre, "total": total}
        for nombre, total in (db.query(Carrera.nombre, func.count(Solicitud.id))
                              .select_from(Solicitud)
                              .join(Carrera, Carrera.id == Solicitud.carrera_id)
                              .group_by(Carrera.nombre)
                              .order_by(func.count(Solicitud.id).desc(), Carrera.nombre).all())
    ]
    bloques = []
    for block in db.query(Bloque).order_by(Bloque.nombre).all():
        horarios = (db.query(Materia.nombre, BloqueMateriaHorario.dia_semana,
                              BloqueMateriaHorario.hora_inicio,
                              BloqueMateriaHorario.hora_fin)
                    .join(BloqueMateriaHorario,
                          Materia.id == BloqueMateriaHorario.materia_id)
                    .filter(BloqueMateriaHorario.bloque_id == block.id)
                    .order_by(BloqueMateriaHorario.dia_semana,
                              BloqueMateriaHorario.hora_inicio, Materia.nombre)
                    .all())
        bloques.append({
            "id": block.id,
            "nombre": block.nombre,
            "convocatoria_id": block.convocatoria_id,
            "carrera_id": block.carrera_id,
            "horarios": [
                {"materia": nombre, "dia_semana": dia,
                 "hora_inicio": inicio.isoformat(), "hora_fin": fin.isoformat()}
                for nombre, dia, inicio, fin in horarios
            ],
            "solicitudes": db.query(func.count(Solicitud.id)).filter(
                Solicitud.bloque_id == block.id).scalar(),
            "cupo_inicial": block.cupo_inicial,
            "incrementos_cupo": db.query(
                func.coalesce(func.sum(BloqueCupoIncremento.cantidad), 0)
            ).filter(BloqueCupoIncremento.bloque_id == block.id).scalar(),
            "capacidad_efectiva": effective_capacity(db, block.id),
            "ocupadas": db.query(func.count(Solicitud.id)).filter(
                Solicitud.bloque_id == block.id,
                Solicitud.estado.in_(_OCCUPIED_STATES),
            ).scalar(),
            "disponibles": effective_capacity(db, block.id) - db.query(
                func.count(Solicitud.id)
            ).filter(
                Solicitud.bloque_id == block.id,
                Solicitud.estado.in_(_OCCUPIED_STATES),
            ).scalar(),
        })
    return {
        "total": sum(por_estado.values()),
        "por_estado": por_estado,
        "por_carrera": por_carrera,
        "por_bloque": [
            {"bloque": nombre, "total": total}
            for nombre, total in (db.query(Bloque.nombre, func.count(Solicitud.id))
                                  .select_from(Solicitud).join(Bloque, Bloque.id == Solicitud.bloque_id)
                                  .group_by(Bloque.nombre).order_by(Bloque.nombre).all())
        ],
        "bloques": bloques,
        "notificaciones_enviadas": db.query(Notificacion).filter_by(estado="ENVIADA").count(),
        "notificaciones_fallidas": db.query(Notificacion).filter_by(estado="FALLIDA").count(),
    }

@router.get("/observaciones-por-documento")
def observaciones_por_documento(db: Session = Depends(get_db)):
    filas = (db.query(Documento.tipo_documento_id, func.count(Documento.id))
             .filter(Documento.estado == "OBSERVADO")
             .group_by(Documento.tipo_documento_id).all())
    return [{"tipo_documento_id": tipo, "cantidad": n} for tipo, n in filas]

admin_router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_roles("admin"))])

class CierreIn(BaseModel):
    actor: str
    motivo: str | None = None

@admin_router.post("/solicitudes/{solicitud_id}/finalizar")
def finalizar(solicitud_id: int, data: CierreIn, db: Session = Depends(get_db)):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    try:
        registrar_transicion(db, sol, "FINALIZADA", data.actor, data.motivo)
    except InvalidTransition as exc:
        raise HTTPException(409, str(exc)) from exc
    return {"estado": sol.estado}

@admin_router.post("/solicitudes/{solicitud_id}/rechazar")
def rechazar(solicitud_id: int, data: CierreIn, db: Session = Depends(get_db)):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    if not data.motivo:
        raise HTTPException(422, "motivo obligatorio para rechazar")
    try:
        registrar_transicion(db, sol, "RECHAZADA", data.actor, data.motivo)
    except InvalidTransition as exc:
        raise HTTPException(409, str(exc)) from exc
    return {"estado": sol.estado}

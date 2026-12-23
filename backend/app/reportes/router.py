from datetime import date, datetime, time
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session
from pydantic import BaseModel, ConfigDict
from app.auth.deps import require_roles
from app.auth.models import Usuario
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
from app.admin_ops.models import AuditoriaOperacion
from app.admin_ops.audit import registrar_auditoria, snapshot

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


class DashboardEstado(BaseModel):
    estado: str
    total: int


class DashboardCarrera(BaseModel):
    carrera: str
    total: int


class DashboardBloque(BaseModel):
    id: int
    bloque: str
    capacidad_efectiva: int
    ocupadas: int
    disponibles: int


class DashboardDocumento(BaseModel):
    pendientes: int
    observados: int


class DashboardDia(BaseModel):
    fecha: date
    total: int


class DashboardCambio(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    entidad: str
    entidad_id: int
    accion: str
    actor_usuario_id: int
    motivo: str | None
    created_at: datetime


class DashboardOut(BaseModel):
    total_solicitudes: int
    solicitudes_por_estado: list[DashboardEstado]
    alumnos_por_carrera: list[DashboardCarrera]
    ocupacion_bloques: list[DashboardBloque]
    documentos: DashboardDocumento
    confirmaciones_diarias: list[DashboardDia]
    cambios_administrativos: list[DashboardCambio]


def _dashboard_solicitudes(
    db: Session,
    convocatoria_id: int | None,
    carrera_id: int | None,
    bloque_id: int | None,
    desde: date | None,
    hasta: date | None,
):
    if desde and hasta and desde > hasta:
        raise HTTPException(422, "La fecha desde debe ser anterior o igual a la fecha hasta.")
    query = db.query(Solicitud)
    if convocatoria_id is not None:
        query = query.filter(Solicitud.convocatoria_id == convocatoria_id)
    if carrera_id is not None:
        query = query.filter(Solicitud.carrera_id == carrera_id)
    if bloque_id is not None:
        query = query.filter(Solicitud.bloque_id == bloque_id)
    if desde:
        query = query.filter(Solicitud.created_at >= datetime.combine(desde, time.min))
    if hasta:
        query = query.filter(Solicitud.created_at <= datetime.combine(hasta, time.max))
    return query


@router.get("/dashboard", response_model=DashboardOut)
def dashboard_operativo(
    convocatoria_id: int | None = None,
    carrera_id: int | None = None,
    bloque_id: int | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    db: Session = Depends(get_db),
):
    solicitudes = _dashboard_solicitudes(
        db, convocatoria_id, carrera_id, bloque_id, desde, hasta
    )
    solicitud_ids = solicitudes.with_entities(Solicitud.id).statement
    total = solicitudes.count()
    por_estado = [
        {"estado": estado, "total": cantidad}
        for estado, cantidad in (
            solicitudes.with_entities(Solicitud.estado, func.count(Solicitud.id))
            .group_by(Solicitud.estado).order_by(Solicitud.estado).all()
        )
    ]
    por_carrera = [
        {"carrera": nombre, "total": cantidad}
        for nombre, cantidad in (
            db.query(Carrera.nombre, func.count(func.distinct(Solicitud.alumno_id)))
            .join(Solicitud, Solicitud.carrera_id == Carrera.id)
            .filter(Solicitud.id.in_(solicitud_ids))
            .group_by(Carrera.nombre).order_by(Carrera.nombre).all()
        )
    ]
    bloques_query = db.query(Bloque)
    if convocatoria_id is not None:
        bloques_query = bloques_query.filter(Bloque.convocatoria_id == convocatoria_id)
    if carrera_id is not None:
        bloques_query = bloques_query.filter(Bloque.carrera_id == carrera_id)
    if bloque_id is not None:
        bloques_query = bloques_query.filter(Bloque.id == bloque_id)
    ocupacion = []
    for bloque in bloques_query.order_by(Bloque.nombre, Bloque.id).all():
        occupied = solicitudes.filter(
            Solicitud.bloque_id == bloque.id,
            Solicitud.estado.in_(_OCCUPIED_STATES),
        ).count()
        capacity = effective_capacity(db, bloque.id)
        ocupacion.append({
            "id": bloque.id, "bloque": bloque.nombre,
            "capacidad_efectiva": capacity, "ocupadas": occupied,
            "disponibles": capacity - occupied,
        })
    document_query = db.query(Documento).filter(Documento.solicitud_id.in_(solicitud_ids))
    documentos = {
        "pendientes": document_query.filter(Documento.estado == "PENDIENTE").count(),
        "observados": document_query.filter(Documento.estado == "OBSERVADO").count(),
    }
    confirmaciones = [
        {"fecha": fecha, "total": cantidad}
        for fecha, cantidad in (
            solicitudes.filter(Solicitud.declaracion_aceptada_en.is_not(None))
            .with_entities(func.date(Solicitud.declaracion_aceptada_en),
                           func.count(Solicitud.id))
            .group_by(func.date(Solicitud.declaracion_aceptada_en))
            .order_by(func.date(Solicitud.declaracion_aceptada_en)).all()
        )
    ]
    cambios_query = db.query(AuditoriaOperacion).filter(
        AuditoriaOperacion.entidad == "solicitud",
        AuditoriaOperacion.entidad_id.in_(solicitud_ids)
    )
    cambios = cambios_query.order_by(
        AuditoriaOperacion.created_at.desc(), AuditoriaOperacion.id.desc()
    ).limit(20).all()
    return {
        "total_solicitudes": total,
        "solicitudes_por_estado": por_estado,
        "alumnos_por_carrera": por_carrera,
        "ocupacion_bloques": ocupacion,
        "documentos": documentos,
        "confirmaciones_diarias": confirmaciones,
        "cambios_administrativos": cambios,
    }


admin_router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_roles("admin"))])

class CierreIn(BaseModel):
    actor: str
    motivo: str | None = None


def _actor_id(db: Session, claims: dict, actor: str) -> int:
    usuario = db.query(Usuario).filter_by(
        email=str(claims.get("sub", "")).strip().lower(), activo=True
    ).first()
    if usuario is not None:
        return usuario.id
    try:
        return int(actor)
    except (TypeError, ValueError) as exc:
        raise HTTPException(401, "actor administrativo no encontrado") from exc


def _transicion_administrativa(
    db: Session, sol: Solicitud, data: CierreIn, nuevo: str, claims: dict
) -> None:
    actor_id = _actor_id(db, claims, data.actor)
    anterior = snapshot(sol, ("id", "estado", "bloque_id", "version"))
    registrar_transicion(db, sol, nuevo, data.actor, data.motivo, commit=False)
    registrar_auditoria(
        db, "solicitud", sol.id, f"TRANSICION_{nuevo}", actor_id,
        data.motivo, anterior, snapshot(sol, ("id", "estado", "bloque_id", "version")),
    )
    db.commit()

@admin_router.post("/solicitudes/{solicitud_id}/finalizar")
def finalizar(solicitud_id: int, data: CierreIn,
              claims: dict = Depends(require_roles("admin")),
              db: Session = Depends(get_db)):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    try:
        _transicion_administrativa(db, sol, data, "FINALIZADA", claims)
    except InvalidTransition as exc:
        raise HTTPException(409, str(exc)) from exc
    return {"estado": sol.estado}

@admin_router.post("/solicitudes/{solicitud_id}/rechazar")
def rechazar(solicitud_id: int, data: CierreIn,
             claims: dict = Depends(require_roles("admin")),
             db: Session = Depends(get_db)):
    sol = db.get(Solicitud, solicitud_id)
    if sol is None:
        raise HTTPException(404, "solicitud no encontrada")
    if not data.motivo:
        raise HTTPException(422, "motivo obligatorio para rechazar")
    try:
        _transicion_administrativa(db, sol, data, "RECHAZADA", claims)
    except InvalidTransition as exc:
        raise HTTPException(409, str(exc)) from exc
    return {"estado": sol.estado}

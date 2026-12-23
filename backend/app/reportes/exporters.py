import csv
import io
from collections import defaultdict
from datetime import date, datetime, time
from zipfile import ZIP_DEFLATED, ZipFile

from fpdf import FPDF
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.catalogos.academic_models import (
    Bloque,
    BloqueCupoIncremento,
    BloqueMateriaHorario,
    Materia,
)
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.catalogos.academic_service import OCCUPIED_STATES
from app.documentos.models import Documento
from app.solicitudes.models import Solicitud


HEADERS = [
    "Alumno", "DNI", "Correo", "Solicitud", "Estado", "Convocatoria",
    "Carrera", "Bloque", "Materia", "Día", "Hora inicio", "Hora fin",
    "Estado documento", "Cupo inicial", "Capacidad efectiva", "Cupo ocupado",
    "Cupo disponible", "Fecha de creación", "Fecha de actualización",
]


def _date_value(value):
    return value.isoformat(sep=" ") if isinstance(value, datetime) else (
        value.isoformat() if value is not None else ""
    )


def filtered_rows(
    db: Session,
    *,
    convocatoria_id: int | None = None,
    carrera_id: int | None = None,
    bloque_id: int | None = None,
    estado: str | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    q: str | None = None,
) -> list[dict]:
    query = (
        db.query(Solicitud, Alumno, Convocatoria, Carrera)
        .join(Alumno, Alumno.id == Solicitud.alumno_id)
        .join(Convocatoria, Convocatoria.id == Solicitud.convocatoria_id)
        .join(Carrera, Carrera.id == Solicitud.carrera_id)
    )
    if convocatoria_id is not None:
        query = query.filter(Solicitud.convocatoria_id == convocatoria_id)
    if carrera_id is not None:
        query = query.filter(Solicitud.carrera_id == carrera_id)
    if bloque_id is not None:
        query = query.filter(Solicitud.bloque_id == bloque_id)
    if estado:
        query = query.filter(Solicitud.estado == estado)
    if desde:
        query = query.filter(Solicitud.created_at >= datetime.combine(desde, time.min))
    if hasta:
        query = query.filter(Solicitud.created_at <= datetime.combine(hasta, time.max))
    if q and q.strip():
        text = f"%{q.strip()}%"
        query = query.filter(
            Alumno.apellido.ilike(text)
            | Alumno.nombres.ilike(text)
            | Alumno.dni.ilike(text)
            | Alumno.email.ilike(text)
            | Solicitud.numero.ilike(text)
        )

    solicitudes = query.order_by(
        Alumno.apellido, Alumno.nombres, Solicitud.id
    ).all()
    solicitud_ids = [solicitud.id for solicitud, *_ in solicitudes]
    bloque_ids = {
        solicitud.bloque_id for solicitud, *_ in solicitudes if solicitud.bloque_id
    }
    bloques = {
        bloque.id: bloque for bloque in db.query(Bloque).filter(Bloque.id.in_(bloque_ids)).all()
    } if bloque_ids else {}
    horarios_por_bloque = defaultdict(list)
    if bloque_ids:
        for horario, materia in (
            db.query(BloqueMateriaHorario, Materia)
            .join(Materia, Materia.id == BloqueMateriaHorario.materia_id)
            .filter(BloqueMateriaHorario.bloque_id.in_(bloque_ids))
            .order_by(
                BloqueMateriaHorario.bloque_id,
                BloqueMateriaHorario.dia_semana,
                BloqueMateriaHorario.hora_inicio,
                Materia.nombre,
            )
            .all()
        ):
            horarios_por_bloque[horario.bloque_id].append((horario, materia))
    documentos_por_solicitud = defaultdict(list)
    if solicitud_ids:
        for status, nombre, solicitud_id in (
            db.query(Documento.estado, TipoDocumento.nombre, Documento.solicitud_id)
            .join(TipoDocumento, TipoDocumento.id == Documento.tipo_documento_id)
            .filter(Documento.solicitud_id.in_(solicitud_ids))
            .order_by(Documento.solicitud_id, Documento.id)
            .all()
        ):
            documentos_por_solicitud[solicitud_id].append((status, nombre))
    ocupadas = dict(
        db.query(Solicitud.bloque_id, func.count(Solicitud.id))
        .filter(
            Solicitud.bloque_id.in_(bloque_ids),
            Solicitud.estado.in_(OCCUPIED_STATES),
        )
        .group_by(Solicitud.bloque_id)
        .all()
    ) if bloque_ids else {}
    incrementos = dict(
        db.query(BloqueCupoIncremento.bloque_id,
                 func.coalesce(func.sum(BloqueCupoIncremento.cantidad), 0))
        .filter(BloqueCupoIncremento.bloque_id.in_(bloque_ids))
        .group_by(BloqueCupoIncremento.bloque_id)
        .all()
    ) if bloque_ids else {}
    rows = []
    for solicitud, alumno, convocatoria, carrera in solicitudes:
        bloque = bloques.get(solicitud.bloque_id)
        horarios = horarios_por_bloque.get(solicitud.bloque_id, [])
        documentos = documentos_por_solicitud.get(solicitud.id, [])
        document_status = " | ".join(
            f"{nombre}: {status}" for status, nombre in documentos
        )
        occupied = ocupadas.get(bloque.id, 0) if bloque else 0
        capacity = (
            bloque.cupo_inicial + incrementos.get(bloque.id, 0)
            if bloque else None
        )
        common = {
            "Alumno": f"{alumno.apellido}, {alumno.nombres}",
            "DNI": alumno.dni,
            "Correo": alumno.email,
            "Solicitud": solicitud.numero,
            "Estado": solicitud.estado,
            "Convocatoria": convocatoria.nombre,
            "Carrera": carrera.nombre,
            "Bloque": bloque.nombre if bloque else "",
            "Estado documento": document_status,
            "Cupo inicial": bloque.cupo_inicial if bloque else "",
            "Capacidad efectiva": capacity if capacity is not None else "",
            "Cupo ocupado": occupied,
            "Cupo disponible": capacity - occupied if capacity is not None else "",
            "Fecha de creación": _date_value(solicitud.created_at),
            "Fecha de actualización": _date_value(solicitud.updated_at),
        }
        if horarios:
            for horario, materia in horarios:
                rows.append({
                    **common,
                    "Materia": materia.nombre,
                    "Día": horario.dia_semana,
                    "Hora inicio": horario.hora_inicio.strftime("%H:%M"),
                    "Hora fin": horario.hora_fin.strftime("%H:%M"),
                })
        else:
            rows.append({
                **common, "Materia": "", "Día": "", "Hora inicio": "", "Hora fin": ""
            })
    return rows


def _safe_csv(value):
    text = "" if value is None else str(value)
    return "'" + text if text.lstrip().startswith(("=", "+", "-", "@")) else text


def csv_bytes(rows: list[dict]) -> bytes:
    output = io.StringIO(newline="")
    writer = csv.writer(output, delimiter=";")
    writer.writerow(HEADERS)
    for row in rows:
        writer.writerow(_safe_csv(row.get(header)) for header in HEADERS)
    return output.getvalue().encode("utf-8-sig")


def _xml_text(value) -> str:
    import html
    return html.escape("" if value is None else str(value))


def xlsx_bytes(rows: list[dict]) -> bytes:
    cells = [HEADERS] + [[row.get(header, "") for header in HEADERS] for row in rows]
    xml_rows = []
    for row_number, values in enumerate(cells, 1):
        xml_rows.append(
            f'<row r="{row_number}">' + "".join(
                f'<c t="inlineStr"><is><t>{_xml_text(value)}</t></is></c>'
                for value in values
            ) + "</row>"
        )
    sheet = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        f"<sheetData>{''.join(xml_rows)}</sheetData></worksheet>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        "</Types>"
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="Exportación" sheetId="1" r:id="rId1"/></sheets></workbook>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    workbook_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )
    with io.BytesIO() as result:
        with ZipFile(result, "w", ZIP_DEFLATED) as archive:
            archive.writestr("[Content_Types].xml", content_types)
            archive.writestr("_rels/.rels", root_rels)
            archive.writestr("xl/workbook.xml", workbook)
            archive.writestr("xl/_rels/workbook.xml.rels", workbook_rels)
            archive.writestr("xl/worksheets/sheet1.xml", sheet)
        return result.getvalue()


def pdf_bytes(rows: list[dict]) -> bytes:
    pdf = FPDF(orientation="L", unit="mm", format="A4")
    pdf.set_auto_page_break(True, margin=10)
    pdf.set_compression(False)
    pdf.add_page()
    pdf.set_font("Helvetica", size=7)
    pdf.cell(0, 6, "Exportación administrativa", new_x="LMARGIN", new_y="NEXT")
    for row in rows:
        text = " | ".join(
            f"{header}: {row.get(header, '')}"
            .encode("latin-1", "replace").decode("latin-1")
            for header in HEADERS
        )
        pdf.multi_cell(0, 4, text)
    return bytes(pdf.output())

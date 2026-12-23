import csv
import io
from datetime import date, datetime, time
from zipfile import ZIP_DEFLATED, ZipFile

from fpdf import FPDF
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.catalogos.academic_models import (
    Bloque,
    BloqueCupoIncremento,
    BloqueMateriaHorario,
    Materia,
)
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.catalogos.academic_service import OCCUPIED_STATES, effective_capacity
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
    rows = []
    for solicitud, alumno, convocatoria, carrera in solicitudes:
        bloque = db.get(Bloque, solicitud.bloque_id) if solicitud.bloque_id else None
        horarios = []
        if bloque:
            horarios = (
                db.query(BloqueMateriaHorario, Materia)
                .join(Materia, Materia.id == BloqueMateriaHorario.materia_id)
                .filter(BloqueMateriaHorario.bloque_id == bloque.id)
                .order_by(
                    BloqueMateriaHorario.dia_semana,
                    BloqueMateriaHorario.hora_inicio,
                    Materia.nombre,
                )
                .all()
            )
        documentos = (
            db.query(Documento.estado, TipoDocumento.nombre)
            .join(TipoDocumento, TipoDocumento.id == Documento.tipo_documento_id)
            .filter(Documento.solicitud_id == solicitud.id)
            .order_by(Documento.id)
            .all()
        )
        document_status = " | ".join(
            f"{nombre}: {status}" for status, nombre in documentos
        )
        occupied = (
            db.query(Solicitud.id)
            .filter(
                Solicitud.bloque_id == bloque.id if bloque else False,
                Solicitud.estado.in_(OCCUPIED_STATES),
            )
            .count()
            if bloque
            else 0
        )
        capacity = effective_capacity(db, bloque.id) if bloque else None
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
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        "</Relationships>"
    )
    with io.BytesIO() as result:
        with ZipFile(result, "w", ZIP_DEFLATED) as archive:
            archive.writestr("[Content_Types].xml", content_types)
            archive.writestr("_rels/.rels", rels)
            archive.writestr("xl/workbook.xml", workbook)
            archive.writestr("xl/_rels/workbook.xml.rels", rels)
            archive.writestr("xl/worksheets/sheet1.xml", sheet)
        return result.getvalue()


def pdf_bytes(rows: list[dict]) -> bytes:
    pdf = FPDF(orientation="L", unit="mm", format="A4")
    pdf.set_auto_page_break(True, margin=10)
    pdf.add_page()
    pdf.set_font("Helvetica", size=7)
    pdf.cell(0, 6, "Exportación administrativa", new_x="LMARGIN", new_y="NEXT")
    for row in rows:
        text = " | ".join(
            str(row.get(header, "")).encode("latin-1", "replace").decode("latin-1")
            for header in ("Alumno", "Solicitud", "Estado", "Convocatoria",
                           "Carrera", "Bloque", "Materia", "Día",
                           "Hora inicio", "Hora fin", "Cupo disponible")
        )
        pdf.multi_cell(0, 4, text)
    return bytes(pdf.output())

import io
from datetime import datetime

import qrcode
from fpdf import FPDF
from fpdf.enums import XPos, YPos


def _qr(url: str) -> io.BytesIO:
    imagen = qrcode.make(url)
    buffer = io.BytesIO()
    imagen.save(buffer, format="PNG")
    buffer.seek(0)
    return buffer


def _encabezado(pdf: FPDF, titulo: str) -> None:
    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(0, 10, titulo, new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.set_font("Helvetica", "", 11)
    pdf.cell(0, 8, "Facultad de Ciencias Económicas - UNT", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(2)


def _campos(pdf: FPDF, campos: list[tuple[str, str]]) -> None:
    label_w = 55
    value_w = pdf.epw - label_w
    for label, value in campos:
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Helvetica", "B", 10)
        pdf.cell(label_w, 7, f"{label}:", border=0)
        pdf.set_font("Helvetica", "", 10)
        pdf.multi_cell(value_w, 7, str(value), border=0, new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _pie_qr(pdf: FPDF, url: str, leyenda: str) -> None:
    pdf.ln(4)
    y = pdf.get_y()
    if y > 230:
        pdf.add_page()
        y = pdf.get_y()
    pdf.image(_qr(url), x=pdf.l_margin, y=y, w=35)
    pdf.set_xy(pdf.l_margin + 40, y + 4)
    pdf.set_font("Helvetica", "", 9)
    pdf.multi_cell(pdf.epw - 40, 5, f"{leyenda}\n{url}", new_x=XPos.LMARGIN, new_y=YPos.NEXT)


def _datos(detalle: dict) -> tuple[dict, dict]:
    return detalle["solicitud"], detalle["alumno"]


def _nombre(alumno: dict) -> str:
    return f"{alumno.get('apellido') or ''}, {alumno.get('nombres') or ''}".strip(", ")


def generar_comprobante_pdf(detalle: dict, consulta_url: str, fecha_presentacion) -> bytes:
    sol, alumno = _datos(detalle)
    pdf = FPDF()
    pdf.set_compression(False)
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    _encabezado(pdf, "Comprobante de preinscripción")
    fecha = fecha_presentacion.strftime("%Y-%m-%d %H:%M UTC") if fecha_presentacion else "-"
    _campos(pdf, [
        ("Número de solicitud", sol.get("numero") or "-"),
        ("Fecha de presentación", fecha),
        ("Apellido y nombres", _nombre(alumno) or "-"),
        ("DNI", alumno.get("dni") or "-"),
        ("Email", alumno.get("email") or "-"),
        ("Carrera", sol.get("carrera") or "-"),
        ("Bloque", sol.get("bloque") or "-"),
        ("Horarios", " | ".join(
            f"{h.get('materia', 'Materia')} (día {h.get('dia_semana')}: "
            f"{h.get('hora_inicio')}-{h.get('hora_fin')})"
            for h in detalle.get("horarios", [])
        ) or "-"),
        ("Convocatoria", f"{sol.get('convocatoria') or '-'} ({sol.get('anio') or '-'})"),
        ("Tipo de ingresante", sol.get("tipo_ingresante") or "-"),
        ("Estado", sol.get("estado") or "-"),
    ])
    pdf.ln(3)
    pdf.set_font("Helvetica", "", 10)
    pdf.multi_cell(pdf.epw, 6,
                   "Este comprobante acredita la presentación de la preinscripción. "
                   "Conservá el número de solicitud para consultar el estado del trámite.",
                   new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    _pie_qr(pdf, consulta_url,
            "Consultá el estado con tu número de solicitud y DNI:")
    return bytes(pdf.output())


def generar_constancia_pdf(detalle: dict, seguimiento_url: str) -> bytes:
    sol, alumno = _datos(detalle)
    pdf = FPDF()
    pdf.set_compression(False)
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    _encabezado(pdf, "Constancia de Preinscripción")
    _campos(pdf, [
        ("Número de solicitud", sol.get("numero") or "-"),
        ("Estado", sol.get("estado") or "-"),
        ("Apellido y nombres", _nombre(alumno)),
        ("DNI", alumno.get("dni") or "-"),
        ("Email", alumno.get("email") or "-"),
        ("Carrera", sol.get("carrera") or "-"),
        ("Bloque", sol.get("bloque") or "-"),
        ("Horarios", " | ".join(
            f"{h.get('materia', 'Materia')} (día {h.get('dia_semana')}: "
            f"{h.get('hora_inicio')}-{h.get('hora_fin')})"
            for h in detalle.get("horarios", [])
        ) or "-"),
        ("Convocatoria", f"{sol.get('convocatoria') or '-'} ({sol.get('anio') or '-'})"),
        ("Tipo de ingresante", sol.get("tipo_ingresante") or "-"),
        ("Fecha de emisión", datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")),
    ])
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
        pdf.multi_cell(pdf.epw, 6, f"- {nombre}: {estado} ({vtxt})",
                       new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    _pie_qr(pdf, seguimiento_url, "QR de seguimiento (requiere ingreso):")
    return bytes(pdf.output())

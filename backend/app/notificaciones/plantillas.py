import re

from sqlalchemy.orm import Session

from app.notificaciones.html_seguro import renderizar_html, sanear_html, texto_de_html
from app.notificaciones.models import PlantillaEmail
from app.notificaciones.templates import URL_PORTAL

EVENTOS = (
    "SOLICITUD_CREADA",
    "DOCUMENTACION_RECIBIDA",
    "DOCUMENTO_OBSERVADO",
    "LISTA_CORRECCION",
    "DOCUMENTACION_APROBADA",
    "TRANSFERENCIA_BLOQUE",
    "SOLICITUD_RECHAZADA",
    "BLOQUE_SIN_CUPO",
    # Existing names remain valid for configured templates and old callers.
    "OBSERVADA",
    "APROBADA",
    "RECHAZADA",
    "CREADA",
    "RECIBIDA",
    "LISTA_PARA_CORRECCION",
    "APROBADA",
    "CAMBIO_BLOQUE",
    "RECHAZADA",
    "SIN_CUPO",
)

_EVENTO_CANONICO = {
    "CREADA": "SOLICITUD_CREADA",
    "RECIBIDA": "DOCUMENTACION_RECIBIDA",
    "LISTA_PARA_CORRECCION": "LISTA_CORRECCION",
    "APROBADA": "DOCUMENTACION_APROBADA",
    "CAMBIO_BLOQUE": "TRANSFERENCIA_BLOQUE",
    "RECHAZADA": "SOLICITUD_RECHAZADA",
    "SIN_CUPO": "BLOQUE_SIN_CUPO",
}

VARIABLES = [
    {"nombre": "alumno_nombre", "descripcion": "Nombre del alumno"},
    {"nombre": "solicitud_numero", "descripcion": "Número de la solicitud"},
    {"nombre": "url_portal", "descripcion": "Dirección del portal del alumno"},
    {"nombre": "observaciones_lista", "descripcion": "Documentos observados con su motivo"},
    {"nombre": "rechazos_lista", "descripcion": "Documentos rechazados con su motivo"},
    {"nombre": "bloque_anterior", "descripcion": "Bloque anterior"},
    {"nombre": "bloque_nuevo", "descripcion": "Bloque nuevo"},
    {"nombre": "materias_lista", "descripcion": "Materias del bloque"},
    {"nombre": "horarios_lista", "descripcion": "Horarios del bloque"},
    {"nombre": "fecha_operacion", "descripcion": "Fecha de la operación"},
    {"nombre": "motivo", "descripcion": "Motivo de la operación"},
]

DEFAULTS: dict[str, dict[str, str]] = {
    "SOLICITUD_CREADA": {
        "asunto": "Solicitud creada – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nSu solicitud {{solicitud_numero}} "
            "fue creada correctamente.\n\nDepartamento de Alumnos – FACE"
        ),
    },
    "DOCUMENTACION_RECIBIDA": {
        "asunto": "Documentación recibida – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nRecibimos la documentación de su "
            "solicitud {{solicitud_numero}} y será revisada.\n\n"
            "Departamento de Alumnos – FACE"
        ),
    },
    "DOCUMENTO_OBSERVADO": {
        "asunto": "Documento observado – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nUn documento de su solicitud "
            "{{solicitud_numero}} fue observado:\n{{observaciones_lista}}\n\n"
            "Departamento de Alumnos – FACE"
        ),
    },
    "LISTA_CORRECCION": {
        "asunto": "Solicitud lista para corrección – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nSu solicitud {{solicitud_numero}} "
            "está lista para que envíe las correcciones solicitadas.\n\n"
            "Departamento de Alumnos – FACE"
        ),
    },
    "DOCUMENTACION_APROBADA": {
        "asunto": "Documentación aprobada – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nLa documentación de su solicitud "
            "{{solicitud_numero}} fue aprobada.\n\nDepartamento de Alumnos – FACE"
        ),
    },
    "TRANSFERENCIA_BLOQUE": {
        "asunto": "Cambio administrativo de bloque – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nLa solicitud {{solicitud_numero}} "
            "fue transferida administrativamente.\nBloque anterior: {{bloque_anterior}}\n"
            "Bloque nuevo: {{bloque_nuevo}}\nMaterias: {{materias_lista}}\n"
            "Horarios: {{horarios_lista}}\nFecha: {{fecha_operacion}}\n"
            "Motivo: {{motivo}}\n\nDepartamento de Alumnos – FACE"
        ),
    },
    "SOLICITUD_RECHAZADA": {
        "asunto": "Preinscripción rechazada – FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nLa solicitud {{solicitud_numero}} "
            "fue rechazada.\n{{rechazos_lista}}\n\nDepartamento de Alumnos – FACE"
        ),
    },
    "BLOQUE_SIN_CUPO": {
        "asunto": "Bloque sin cupo – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nEl bloque seleccionado para la "
            "solicitud {{solicitud_numero}} no tiene cupo disponible.\n\n"
            "Departamento de Alumnos – FACE"
        ),
    },
    "OBSERVADA": {
        "asunto": "Observaciones en su documentación – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nDurante la revisión de su documentación "
            "correspondiente a la preinscripción en FACE se detectaron las "
            "siguientes observaciones:\n{{observaciones_lista}}\n\nPara subsanarlas ingrese a "
            "{{url_portal}}.\nSolicitud: {{solicitud_numero}}.\n\nDepartamento de Alumnos – FACE"
        ),
    },
    "APROBADA": {
        "asunto": "Documentación aprobada – Preinscripción FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nSu documentación de la solicitud "
            "{{solicitud_numero}} fue aprobada. Puede continuar el trámite administrativo en "
            "{{url_portal}}.\n\nDepartamento de Alumnos – FACE"
        ),
    },
    "RECHAZADA": {
        "asunto": "Preinscripción rechazada – FACE",
        "cuerpo": (
            "Estimado/a {{alumno_nombre}}:\n\nLa solicitud {{solicitud_numero}} fue rechazada en la "
            "auditoría documental por los siguientes motivos:\n{{rechazos_lista}}\n\n"
            "Departamento de Alumnos – FACE"
        ),
    },
}

_PLACEHOLDER = re.compile(r"{{\s*([a-zA-Z_][a-zA-Z_0-9]*)\s*}}")
_NOMBRES_VALIDOS = {v["nombre"] for v in VARIABLES}


def placeholders_desconocidos(texto: str) -> list[str]:
    return sorted({m for m in _PLACEHOLDER.findall(texto) if m not in _NOMBRES_VALIDOS})


def _lista_observaciones(observaciones: list[dict]) -> str:
    return "\n".join(
        f"{i}. {o.get('nombre', o.get('documento_id', ''))}: {o.get('motivo', '')}"
        for i, o in enumerate(observaciones, 1))


def _lista_rechazos(rechazados: list[dict]) -> str:
    return "\n".join(
        f"- {o.get('nombre', o.get('documento_id', ''))}: {o.get('motivo', '')}"
        for o in rechazados)


def construir_contexto(nombre: str, numero: str, datos: dict) -> dict[str, str]:
    def lista(valores: object) -> str:
        if isinstance(valores, str):
            return valores
        return ", ".join(str(valor) for valor in (valores or []))

    return {
        "alumno_nombre": nombre,
        "solicitud_numero": numero,
        "url_portal": URL_PORTAL,
        "observaciones_lista": _lista_observaciones(datos.get("observaciones", [])),
        "rechazos_lista": _lista_rechazos(datos.get("rechazados", [])),
        "bloque_anterior": str(datos.get("bloque_anterior", "")),
        "bloque_nuevo": str(datos.get("bloque_nuevo", "")),
        "materias_lista": lista(datos.get("materias", [])),
        "horarios_lista": lista(datos.get("horarios", [])),
        "fecha_operacion": str(datos.get("fecha", datos.get("fecha_operacion", ""))),
        "motivo": str(datos.get("motivo", "")),
    }


def renderizar(texto: str, contexto: dict[str, str]) -> str:
    return _PLACEHOLDER.sub(
        lambda m: contexto.get(m.group(1), m.group(0)), texto)


def preparar_plantilla(asunto: str, cuerpo: str,
                       cuerpo_html: str | None) -> dict[str, str | None]:
    asunto = asunto.strip()
    if not asunto or len(asunto) > 200:
        raise ValueError("el asunto debe tener entre 1 y 200 caracteres")
    if cuerpo_html is not None:
        if not cuerpo_html.strip() or len(cuerpo_html) > 5000:
            raise ValueError("el HTML debe tener entre 1 y 5000 caracteres")
        cuerpo_html = sanear_html(cuerpo_html)
        cuerpo = texto_de_html(cuerpo_html)
        if not cuerpo_html.strip() or len(cuerpo_html) > 5000:
            raise ValueError("el HTML debe tener entre 1 y 5000 caracteres")
    else:
        cuerpo = cuerpo.strip()
    if not cuerpo or len(cuerpo) > 5000:
        raise ValueError("el cuerpo debe tener entre 1 y 5000 caracteres")
    desconocidas = placeholders_desconocidos(
        f"{asunto}\n{cuerpo}\n{cuerpo_html or ''}"
    )
    if desconocidas:
        raise ValueError(f"variables desconocidas: {', '.join(desconocidas)}")
    return {"asunto": asunto, "cuerpo": cuerpo, "cuerpo_html": cuerpo_html}


def plantilla_vigente(db: Session, evento: str) -> dict[str, str | None]:
    fila = db.query(PlantillaEmail).filter_by(evento=evento).one_or_none()
    evento = _EVENTO_CANONICO.get(evento, evento)
    if evento not in DEFAULTS:
        # Otros eventos usan el texto de aprobación.
        evento = "APROBADA"
        fila = db.query(PlantillaEmail).filter_by(evento=evento).one_or_none()
    if fila is None:
        return {**DEFAULTS[evento], "cuerpo_html": None}
    return {"asunto": fila.asunto, "cuerpo": fila.cuerpo,
            "cuerpo_html": fila.cuerpo_html}


def renderizar_mensaje(base: dict, contexto: dict[str, str]) -> dict:
    html = base.get("cuerpo_html")
    return {
        "asunto": renderizar(base["asunto"], contexto),
        "cuerpo": renderizar(base["cuerpo"], contexto),
        "cuerpo_html": renderizar_html(html, contexto) if html is not None else None,
    }


def construir_mensaje_completo(db: Session, evento: str, nombre: str,
                               numero: str, datos: dict) -> dict:
    return renderizar_mensaje(plantilla_vigente(db, evento),
                             construir_contexto(nombre, numero, datos))


def construir_mensaje(db: Session, evento: str, nombre: str, numero: str,
                      datos: dict) -> tuple[str, str]:
    mensaje = construir_mensaje_completo(db, evento, nombre, numero, datos)
    return mensaje["asunto"], mensaje["cuerpo"]

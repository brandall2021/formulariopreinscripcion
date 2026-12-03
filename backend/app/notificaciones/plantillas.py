import re

from sqlalchemy.orm import Session

from app.notificaciones.models import PlantillaEmail
from app.notificaciones.templates import URL_PORTAL

EVENTOS = ("OBSERVADA", "APROBADA", "RECHAZADA")

VARIABLES = [
    {"nombre": "alumno_nombre", "descripcion": "Nombre del alumno"},
    {"nombre": "solicitud_numero", "descripcion": "Número de la solicitud"},
    {"nombre": "url_portal", "descripcion": "Dirección del portal del alumno"},
    {"nombre": "observaciones_lista", "descripcion": "Documentos observados con su motivo"},
    {"nombre": "rechazos_lista", "descripcion": "Documentos rechazados con su motivo"},
]

DEFAULTS: dict[str, dict[str, str]] = {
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

_PLACEHOLDER = re.compile(r"{{\s*([a-z_]+)\s*}}")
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
    return {
        "alumno_nombre": nombre,
        "solicitud_numero": numero,
        "url_portal": URL_PORTAL,
        "observaciones_lista": _lista_observaciones(datos.get("observaciones", [])),
        "rechazos_lista": _lista_rechazos(datos.get("rechazados", [])),
    }


def renderizar(texto: str, contexto: dict[str, str]) -> str:
    return _PLACEHOLDER.sub(
        lambda m: contexto.get(m.group(1), m.group(0)), texto)


def plantilla_vigente(db: Session, evento: str) -> dict[str, str]:
    if evento not in DEFAULTS:
        # Otros eventos (p. ej. DOCUMENTACION_APROBADA) usan el texto de aprobación.
        evento = "APROBADA"
    fila = db.query(PlantillaEmail).filter_by(evento=evento).one_or_none()
    if fila is None:
        return dict(DEFAULTS[evento])
    return {"asunto": fila.asunto, "cuerpo": fila.cuerpo}


def construir_mensaje(db: Session, evento: str, nombre: str, numero: str,
                      datos: dict) -> tuple[str, str]:
    base = plantilla_vigente(db, evento)
    contexto = construir_contexto(nombre, numero, datos)
    return renderizar(base["asunto"], contexto), renderizar(base["cuerpo"], contexto)

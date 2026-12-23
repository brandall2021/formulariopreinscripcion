URL_PORTAL = "https://inscripciones.face.unt.edu.ar"

def plantilla_observaciones(nombre: str, numero: str,
                            observaciones: list[dict]) -> tuple[str, str]:
    items = "\n".join(f"{i}. {o.get('nombre', o['documento_id'])}: {o['motivo']}"
                      for i, o in enumerate(observaciones, 1))
    asunto = "Observaciones en su documentación – Preinscripción FACE"
    cuerpo = (f"Estimado/a {nombre}:\n\nDurante la revisión de su documentación "
              f"correspondiente a la preinscripción en FACE se detectaron las "
              f"siguientes observaciones:\n{items}\n\nPara subsanarlas ingrese a "
              f"{URL_PORTAL}.\nSolicitud: {numero}.\n\nDepartamento de Alumnos – FACE")
    return asunto, cuerpo

def plantilla_aprobada(nombre: str, numero: str) -> tuple[str, str]:
    asunto = "Documentación aprobada – Preinscripción FACE"
    cuerpo = (f"Estimado/a {nombre}:\n\nSu documentación de la solicitud {numero} "
              f"fue aprobada. Puede continuar el trámite administrativo en {URL_PORTAL}.\n\n"
              f"Departamento de Alumnos – FACE")
    return asunto, cuerpo

def plantilla_rechazada(nombre: str, numero: str,
                         rechazados: list[dict]) -> tuple[str, str]:
    motivos = "\n".join(f"- {doc['nombre']}: {doc['motivo']}" for doc in rechazados)
    asunto = "Preinscripción rechazada – FACE"
    cuerpo = (f"Estimado/a {nombre}:\n\nLa solicitud {numero} fue rechazada en la "
              f"auditoría documental por los siguientes motivos:\n{motivos}\n\n"
              "Departamento de Alumnos – FACE")
    return asunto, cuerpo


def plantilla_transferencia_bloque(
    nombre: str,
    numero: str,
    bloque_anterior: str,
    bloque_nuevo: str,
    materias: list[str],
    horarios: list[str],
    fecha: str,
    motivo: str,
) -> tuple[str, str]:
    """Build the operational block-transfer message in plain text."""
    asunto = "Cambio administrativo de bloque – Preinscripción FACE"
    cuerpo = (
        f"Estimado/a {nombre}:\n\nLa solicitud {numero} fue transferida "
        "administrativamente.\n"
        f"Bloque anterior: {bloque_anterior}\n"
        f"Bloque nuevo: {bloque_nuevo}\n"
        f"Materias: {', '.join(materias)}\n"
        f"Horarios: {', '.join(horarios)}\n"
        f"Fecha: {fecha}\n"
        f"Motivo: {motivo}\n\n"
        f"Departamento de Alumnos – FACE"
    )
    return asunto, cuerpo

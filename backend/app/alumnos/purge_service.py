from datetime import datetime
from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auditorias.models import Auditoria, Observacion
from app.auth.models import OtpCodigo
from app.consentimientos.models import Consentimiento
from app.documentos.models import Documento, DocumentoVersion
from app.historial.models import HistorialEstado
from app.notificaciones.models import Notificacion
from app.solicitudes.models import Solicitud
from app.alumnos.purge_models import PurgaAlumno


PENDIENTE = "PENDIENTE"
PROCESANDO = "PROCESANDO"
REINTENTABLE = "REINTENTABLE"
COMPLETADA = "COMPLETADA"
_ESTADOS_ACTIVOS = (PENDIENTE, PROCESANDO, REINTENTABLE)


def _normalizar_dni(dni: str) -> str:
    return "".join(caracter for caracter in dni if caracter.isdigit())


def solicitar_purga(
    db: Session,
    alumno_id: int,
    dni: str,
    actor: str,
) -> PurgaAlumno:
    alumno = db.execute(
        select(Alumno).where(Alumno.id == alumno_id).with_for_update()
    ).scalar_one_or_none()
    if alumno is None:
        raise ValueError("alumno no encontrado")
    if not _normalizar_dni(dni) or (
        _normalizar_dni(dni) != _normalizar_dni(alumno.dni)
    ):
        raise ValueError("la confirmación del DNI no coincide")

    activa = db.execute(
        select(PurgaAlumno.id).where(
            PurgaAlumno.alumno_id == alumno.id,
            PurgaAlumno.estado.in_(_ESTADOS_ACTIVOS),
        ).limit(1)
    ).scalar_one_or_none()
    if activa is not None:
        raise ValueError("ya existe una purga activa para el alumno")

    alumno.activo = False
    operacion = PurgaAlumno(
        alumno_id=alumno.id,
        actor=actor.strip().lower(),
        estado=PENDIENTE,
        intentos=0,
    )
    db.add(operacion)
    db.commit()
    db.refresh(operacion)
    return operacion


def _marcar_reintentable(db: Session, operacion_id: UUID, error_code: str) -> bool:
    return marcar_purga_reintentable(
        db,
        operacion_id,
        error_code,
        expected_states=(PROCESANDO,),
    )


def marcar_purga_reintentable(
    db: Session,
    operacion_id: UUID | str,
    error_code: str,
    expected_states: tuple[str, ...] = (PENDIENTE, REINTENTABLE),
) -> bool:
    try:
        operacion_uuid = UUID(str(operacion_id))
    except (TypeError, ValueError):
        return False
    db.rollback()
    resultado = db.execute(
        update(PurgaAlumno)
        .where(
            PurgaAlumno.id == operacion_uuid,
            PurgaAlumno.estado.in_(expected_states),
        )
        .values(
            estado=REINTENTABLE,
            ultimo_error_code=error_code,
            updated_at=datetime.utcnow(),
        )
    )
    db.commit()
    return resultado.rowcount == 1


def _filas_eliminadas(db: Session, alumno_id: int, alumno_email: str) -> None:
    solicitud_ids = select(Solicitud.id).where(Solicitud.alumno_id == alumno_id)
    documento_ids = select(Documento.id).where(
        Documento.solicitud_id.in_(solicitud_ids)
    )
    auditoria_ids = select(Auditoria.id).where(
        Auditoria.solicitud_id.in_(solicitud_ids)
    )

    db.execute(delete(Consentimiento).where(Consentimiento.alumno_id == alumno_id))
    db.execute(
        delete(OtpCodigo).where(func.lower(OtpCodigo.email) == alumno_email.lower())
    )
    db.execute(
        delete(Notificacion).where(Notificacion.solicitud_id.in_(solicitud_ids))
    )
    db.execute(
        delete(HistorialEstado).where(HistorialEstado.solicitud_id.in_(solicitud_ids))
    )
    db.execute(
        delete(Observacion).where(
            (Observacion.auditoria_id.in_(auditoria_ids))
            | (Observacion.documento_id.in_(documento_ids))
        )
    )
    db.execute(
        delete(DocumentoVersion).where(
            DocumentoVersion.documento_id.in_(documento_ids)
        )
    )
    db.execute(delete(Auditoria).where(Auditoria.id.in_(auditoria_ids)))
    db.execute(delete(Documento).where(Documento.id.in_(documento_ids)))
    db.execute(delete(Solicitud).where(Solicitud.id.in_(solicitud_ids)))
    db.execute(delete(Alumno).where(Alumno.id == alumno_id))


def procesar_purga(
    operacion_id: UUID | str,
    db: Session,
    store,
) -> PurgaAlumno:
    try:
        operacion_uuid = UUID(str(operacion_id))
    except (TypeError, ValueError) as exc:
        raise ValueError("operación de purga inválida") from exc

    operacion = db.get(PurgaAlumno, operacion_uuid)
    if operacion is None:
        raise ValueError("operación de purga no encontrada")
    if operacion.estado == COMPLETADA:
        return operacion

    resultado = db.execute(
        update(PurgaAlumno)
        .where(
            PurgaAlumno.id == operacion_uuid,
            PurgaAlumno.estado.in_((PENDIENTE, REINTENTABLE)),
        )
        .values(
            estado=PROCESANDO,
            intentos=PurgaAlumno.intentos + 1,
            updated_at=datetime.utcnow(),
            ultimo_error_code=None,
        )
    )
    db.commit()
    if resultado.rowcount != 1:
        db.refresh(operacion)
        return operacion
    db.refresh(operacion)
    alumno_id = operacion.alumno_id
    if alumno_id is None:
        _marcar_reintentable(db, operacion_uuid, "ALUMNO_ID_AUSENTE")
        raise RuntimeError("purga reintentable")

    try:
        alumno_email = db.execute(
            select(Alumno.email).where(Alumno.id == alumno_id)
        ).scalar_one_or_none()
        keys = list(db.execute(
            select(DocumentoVersion.object_key)
            .join(Documento, Documento.id == DocumentoVersion.documento_id)
            .join(Solicitud, Solicitud.id == Documento.solicitud_id)
            .where(Solicitud.alumno_id == alumno_id)
        ).scalars())
    except Exception:
        try:
            _marcar_reintentable(db, operacion_uuid, "BASE_DATOS_ERROR")
        except Exception:
            db.rollback()
        raise RuntimeError("purga reintentable: base de datos") from None
    if alumno_email is None:
        _marcar_reintentable(db, operacion_uuid, "ALUMNO_NO_ENCONTRADO")
        raise RuntimeError("purga reintentable")
    db.rollback()

    try:
        for key in keys:
            store.delete_object(key)
    except Exception:
        try:
            _marcar_reintentable(db, operacion_uuid, "ALMACENAMIENTO_ERROR")
        except Exception:
            db.rollback()
        raise RuntimeError("purga reintentable: almacenamiento") from None

    try:
        with db.begin():
            _filas_eliminadas(db, alumno_id, alumno_email)
            actualizada = db.get(PurgaAlumno, operacion_uuid)
            if actualizada is None:
                raise RuntimeError("operación de purga no encontrada")
            actualizada.alumno_id = None
            actualizada.estado = COMPLETADA
            actualizada.ultimo_error_code = None
            actualizada.completed_at = datetime.utcnow()
            actualizada.updated_at = actualizada.completed_at
    except Exception:
        try:
            _marcar_reintentable(db, operacion_uuid, "BASE_DATOS_ERROR")
        except Exception:
            db.rollback()
        raise RuntimeError("purga reintentable: base de datos") from None

    resultado_final = db.get(PurgaAlumno, operacion_uuid)
    if resultado_final is None:
        raise RuntimeError("operación de purga no encontrada")
    return resultado_final

"""Plantillas de correo editables por evento."""
from datetime import datetime

import sqlalchemy as sa
from alembic import op


revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

_CUERPO_OBSERVADA = (
    "Estimado/a {{alumno_nombre}}:\n\nDurante la revisión de su documentación "
    "correspondiente a la preinscripción en FACE se detectaron las "
    "siguientes observaciones:\n{{observaciones_lista}}\n\nPara subsanarlas ingrese a "
    "{{url_portal}}.\nSolicitud: {{solicitud_numero}}.\n\nDepartamento de Alumnos – FACE"
)
_CUERPO_APROBADA = (
    "Estimado/a {{alumno_nombre}}:\n\nSu documentación de la solicitud "
    "{{solicitud_numero}} fue aprobada. Puede continuar el trámite administrativo en "
    "{{url_portal}}.\n\nDepartamento de Alumnos – FACE"
)
_CUERPO_RECHAZADA = (
    "Estimado/a {{alumno_nombre}}:\n\nLa solicitud {{solicitud_numero}} fue rechazada en la "
    "auditoría documental por los siguientes motivos:\n{{rechazos_lista}}\n\n"
    "Departamento de Alumnos – FACE"
)


def upgrade():
    plantillas = op.create_table(
        "plantillas_email",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("evento", sa.String(length=40), nullable=False, unique=True),
        sa.Column("asunto", sa.String(length=200), nullable=False),
        sa.Column("cuerpo", sa.Text(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("updated_by", sa.String(length=255), nullable=False),
    )
    op.create_index("ix_plantillas_email_evento", "plantillas_email", ["evento"])
    ahora = datetime.utcnow()
    op.bulk_insert(plantillas, [
        {"evento": "OBSERVADA",
         "asunto": "Observaciones en su documentación – Preinscripción FACE",
         "cuerpo": _CUERPO_OBSERVADA, "updated_at": ahora, "updated_by": "sistema"},
        {"evento": "APROBADA",
         "asunto": "Documentación aprobada – Preinscripción FACE",
         "cuerpo": _CUERPO_APROBADA, "updated_at": ahora, "updated_by": "sistema"},
        {"evento": "RECHAZADA",
         "asunto": "Preinscripción rechazada – FACE",
         "cuerpo": _CUERPO_RECHAZADA, "updated_at": ahora, "updated_by": "sistema"},
    ])


def downgrade():
    op.drop_index("ix_plantillas_email_evento", table_name="plantillas_email")
    op.drop_table("plantillas_email")

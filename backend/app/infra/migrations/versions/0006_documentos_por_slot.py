"""Varios archivos por requisito: documentos por slot."""
import sqlalchemy as sa
from alembic import op


revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

_UNIQUE_VIEJO = "documentos_solicitud_id_tipo_documento_id_key"
_INDICE_SLOT = "uq_documentos_slot"


def upgrade() -> None:
    op.add_column(
        "documentos",
        sa.Column("orden", sa.Integer(), nullable=False, server_default="1"),
    )
    # Antes de esta migración REEMPLAZADO significaba "nueva versión enviada",
    # no "archivo quitado". Conservarlos como archivos activos al cambiar
    # la semántica del estado y del índice parcial.
    op.execute(sa.text("""
        UPDATE documentos SET estado = CASE
            WHEN version_vigente_id IS NULL THEN 'RECIBIDO'
            ELSE 'EN_REVISION'
        END
        WHERE estado = 'REEMPLAZADO'
    """))
    op.drop_constraint(_UNIQUE_VIEJO, "documentos", type_="unique")
    op.create_index(
        _INDICE_SLOT,
        "documentos",
        ["solicitud_id", "tipo_documento_id", "orden"],
        unique=True,
        postgresql_where=sa.text("estado <> 'REEMPLAZADO'"),
    )


def downgrade() -> None:
    op.drop_index(_INDICE_SLOT, table_name="documentos")
    op.create_unique_constraint(
        _UNIQUE_VIEJO, "documentos", ["solicitud_id", "tipo_documento_id"]
    )
    op.drop_column("documentos", "orden")

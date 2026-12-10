"""Crear registro durable para purga de alumnos."""
from alembic import op
import sqlalchemy as sa


revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "eliminaciones_alumnos",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("alumno_id", sa.Integer(), nullable=True),
        sa.Column("actor", sa.String(length=255), nullable=False),
        sa.Column("estado", sa.String(length=20), nullable=False),
        sa.Column("intentos", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("ultimo_error_code", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_eliminaciones_alumnos_estado_created_at",
        "eliminaciones_alumnos",
        ["estado", "created_at"],
    )
    op.create_index(
        "ix_eliminaciones_alumnos_alumno_id",
        "eliminaciones_alumnos",
        ["alumno_id"],
    )


def downgrade():
    op.drop_index(
        "ix_eliminaciones_alumnos_alumno_id",
        table_name="eliminaciones_alumnos",
    )
    op.drop_index(
        "ix_eliminaciones_alumnos_estado_created_at",
        table_name="eliminaciones_alumnos",
    )
    op.drop_table("eliminaciones_alumnos")

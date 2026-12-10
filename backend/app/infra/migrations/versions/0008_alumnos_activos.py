"""Agregar baja lógica al padrón de alumnos."""
import sqlalchemy as sa
from alembic import op


revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "alumnos",
        sa.Column("activo", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.create_index("ix_alumnos_activo", "alumnos", ["activo"])


def downgrade():
    op.drop_index("ix_alumnos_activo", table_name="alumnos")
    op.drop_column("alumnos", "activo")

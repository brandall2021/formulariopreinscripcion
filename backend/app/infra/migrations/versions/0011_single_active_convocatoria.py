"""Prevent more than one active convocatoria at the database boundary."""

from alembic import op
import sqlalchemy as sa


revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index(
        "uq_convocatorias_una_activa",
        "convocatorias",
        ["activa"],
        unique=True,
        sqlite_where=sa.text("activa = 1"),
        postgresql_where=sa.text("activa IS TRUE"),
    )


def downgrade():
    op.drop_index("uq_convocatorias_una_activa", table_name="convocatorias")

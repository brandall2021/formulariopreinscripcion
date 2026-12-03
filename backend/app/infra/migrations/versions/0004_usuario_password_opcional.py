"""Permitir usuarios administrativos sin contraseña local."""
from alembic import op
import sqlalchemy as sa


revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column(
        "usuarios",
        "password_hash",
        existing_type=sa.String(length=255),
        nullable=True,
    )


def downgrade():
    op.alter_column(
        "usuarios",
        "password_hash",
        existing_type=sa.String(length=255),
        nullable=False,
    )

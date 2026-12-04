"""HTML opcional para plantillas y notificaciones de correo."""
import sqlalchemy as sa
from alembic import op


revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("plantillas_email", sa.Column("cuerpo_html", sa.Text(), nullable=True))
    op.add_column("notificaciones", sa.Column("cuerpo_html", sa.Text(), nullable=True))


def downgrade():
    op.drop_column("notificaciones", "cuerpo_html")
    op.drop_column("plantillas_email", "cuerpo_html")

"""Add administrative block transfer and action audit records."""

from alembic import op
import sqlalchemy as sa


revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "transferencias_bloque",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("solicitud_id", sa.Integer(), nullable=False),
        sa.Column("bloque_anterior_id", sa.Integer(), nullable=True),
        sa.Column("bloque_nuevo_id", sa.Integer(), nullable=False),
        sa.Column("motivo", sa.Text(), nullable=False),
        sa.Column("actor_usuario_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["solicitud_id"], ["solicitudes.id"]),
        sa.ForeignKeyConstraint(["bloque_anterior_id"], ["bloques.id"]),
        sa.ForeignKeyConstraint(["bloque_nuevo_id"], ["bloques.id"]),
        sa.ForeignKeyConstraint(["actor_usuario_id"], ["usuarios.id"]),
    )
    op.create_index(
        "ix_transferencias_bloque_solicitud",
        "transferencias_bloque",
        ["solicitud_id", "created_at"],
    )
    op.create_table(
        "auditorias_operaciones",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("entidad", sa.String(length=80), nullable=False),
        sa.Column("entidad_id", sa.Integer(), nullable=False),
        sa.Column("accion", sa.String(length=80), nullable=False),
        sa.Column("actor_usuario_id", sa.Integer(), nullable=False),
        sa.Column("motivo", sa.Text(), nullable=True),
        sa.Column("valor_anterior", sa.Text(), nullable=True),
        sa.Column("valor_nuevo", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["actor_usuario_id"], ["usuarios.id"]),
    )
    op.create_index(
        "ix_auditorias_operaciones_entidad_fecha",
        "auditorias_operaciones",
        ["entidad", "entidad_id", "created_at"],
    )


def downgrade():
    op.drop_index(
        "ix_auditorias_operaciones_entidad_fecha",
        table_name="auditorias_operaciones",
    )
    op.drop_table("auditorias_operaciones")
    op.drop_index(
        "ix_transferencias_bloque_solicitud",
        table_name="transferencias_bloque",
    )
    op.drop_table("transferencias_bloque")

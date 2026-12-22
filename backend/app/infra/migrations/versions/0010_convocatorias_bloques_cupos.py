"""Add academic blocks, schedules, and quota increments."""

from alembic import op
import sqlalchemy as sa


revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index("ix_convocatorias_activa", "convocatorias", ["activa"])
    op.create_table(
        "materias",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("nombre", sa.String(length=160), nullable=False),
        sa.Column("activa", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "bloques",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("convocatoria_id", sa.Integer(), nullable=False),
        sa.Column("carrera_id", sa.Integer(), nullable=False),
        sa.Column("nombre", sa.String(length=160), nullable=False),
        sa.Column("cupo_inicial", sa.Integer(), nullable=False),
        sa.Column("activo", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.ForeignKeyConstraint(["convocatoria_id"], ["convocatorias.id"]),
        sa.ForeignKeyConstraint(["carrera_id"], ["carreras.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_bloques_convocatoria_activo", "bloques", ["convocatoria_id", "activo"]
    )
    op.create_table(
        "bloques_materias_horarios",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("bloque_id", sa.Integer(), nullable=False),
        sa.Column("materia_id", sa.Integer(), nullable=False),
        sa.Column("dia_semana", sa.Integer(), nullable=False),
        sa.Column("hora_inicio", sa.Time(), nullable=False),
        sa.Column("hora_fin", sa.Time(), nullable=False),
        sa.ForeignKeyConstraint(["bloque_id"], ["bloques.id"]),
        sa.ForeignKeyConstraint(["materia_id"], ["materias.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("bloque_id", "materia_id"),
    )
    op.create_table(
        "bloques_cupos_incrementos",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("bloque_id", sa.Integer(), nullable=False),
        sa.Column("fecha", sa.Date(), nullable=False),
        sa.Column("cantidad", sa.Integer(), nullable=False),
        sa.Column("actor_usuario_id", sa.Integer(), nullable=False),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["actor_usuario_id"], ["usuarios.id"]),
        sa.ForeignKeyConstraint(["bloque_id"], ["bloques.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint(
            "cantidad > 0",
            name="ck_bloques_cupos_incrementos_cantidad_positiva",
        ),
        sa.UniqueConstraint("bloque_id", "idempotency_key"),
    )
    op.add_column(
        "solicitudes",
        sa.Column("bloque_id", sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        "fk_solicitudes_bloque_id", "solicitudes", "bloques", ["bloque_id"], ["id"]
    )
    op.create_index(
        "ix_solicitudes_bloque_estado", "solicitudes", ["bloque_id", "estado"]
    )


def downgrade():
    op.drop_index("ix_solicitudes_bloque_estado", table_name="solicitudes")
    op.drop_constraint("fk_solicitudes_bloque_id", "solicitudes", type_="foreignkey")
    op.drop_column("solicitudes", "bloque_id")
    op.drop_table("bloques_cupos_incrementos")
    op.drop_table("bloques_materias_horarios")
    op.drop_index("ix_bloques_convocatoria_activo", table_name="bloques")
    op.drop_table("bloques")
    op.drop_table("materias")
    op.drop_index("ix_convocatorias_activa", table_name="convocatorias")

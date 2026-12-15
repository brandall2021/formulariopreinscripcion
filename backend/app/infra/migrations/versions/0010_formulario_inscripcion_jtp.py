"""Agregar el formulario de inscripción JTP al catálogo documental."""
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade():
    op.execute("""
        UPDATE tipos_documentos
        SET codigo = 'formulario_inscripcion_jtp',
            nombre = 'Formulario de Inscripción JTP completado',
            descripcion = 'Descargá el formulario, completalo y firmalo antes de subirlo.',
            formatos = 'pdf',
            tamano_maximo_bytes = 10485760
        WHERE codigo = 'nota_inscripcion'
    """)
    op.execute("""
        INSERT INTO tipos_documentos
            (codigo, nombre, descripcion, formatos, tamano_maximo_bytes)
        VALUES (
            'formulario_inscripcion_jtp',
            'Formulario de Inscripción JTP completado',
            'Descargá el formulario, completalo y firmalo antes de subirlo.',
            'pdf',
            10485760
        )
        ON CONFLICT (codigo) DO UPDATE SET
            nombre = EXCLUDED.nombre,
            descripcion = EXCLUDED.descripcion,
            formatos = EXCLUDED.formatos,
            tamano_maximo_bytes = EXCLUDED.tamano_maximo_bytes
    """)
    # Si la convocatoria ya fue cargada, conserva sus tipos de ingresante y
    # carreras existentes y agrega el formulario como requisito obligatorio.
    op.execute("""
        INSERT INTO requisitos_documentales
            (convocatoria_id, carrera_id, tipo_ingresante, tipo_documento_id, obligatorio)
        SELECT c.id, r.carrera_id, r.tipo_ingresante, t.id, TRUE
        FROM convocatorias c
        JOIN requisitos_documentales r ON r.convocatoria_id = c.id
        CROSS JOIN tipos_documentos t
        WHERE c.nombre = 'Concurso de Docentes Auxiliares de la UNT'
          AND t.codigo = 'formulario_inscripcion_jtp'
        GROUP BY c.id, r.carrera_id, r.tipo_ingresante, t.id
        ON CONFLICT (convocatoria_id, carrera_id, tipo_ingresante, tipo_documento_id)
        DO UPDATE SET obligatorio = TRUE
    """)


def downgrade():
    op.execute("""
        DELETE FROM requisitos_documentales
        WHERE tipo_documento_id = (
            SELECT id FROM tipos_documentos
            WHERE codigo = 'formulario_inscripcion_jtp'
        )
    """)
    op.execute("""
        DELETE FROM tipos_documentos
        WHERE codigo = 'formulario_inscripcion_jtp'
    """)

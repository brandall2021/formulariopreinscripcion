import os
import subprocess
import sys
from pathlib import Path
from sqlalchemy import inspect, text
import app.main  # noqa: F401 — registra los 15 modelos en Base.metadata
from app.infra.config import get_settings
from app.infra.db import Base

TABLAS = {
    "alumnos", "auditorias", "consentimientos", "convocatorias", "carreras",
    "documento_versiones", "documentos", "historial_estados", "notificaciones",
    "observaciones", "otp_codigos", "requisitos_documentales", "solicitudes",
    "tipos_documentos", "usuarios",
}


def test_migracion_crea_todas_las_tablas(test_engine):
    Base.metadata.drop_all(test_engine)
    with test_engine.connect() as conn:
        conn.execute(text("DROP TABLE IF EXISTS alembic_version"))
        conn.commit()
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=Path(__file__).resolve().parents[1], check=True,
        env={**os.environ, "DATABASE_URL": get_settings().test_database_url},
        capture_output=True,
    )
    tablas = set(inspect(test_engine).get_table_names())
    assert TABLAS <= tablas
    password_hash = next(
        column for column in inspect(test_engine).get_columns("usuarios")
        if column["name"] == "password_hash"
    )
    assert password_hash["nullable"] is True
    with test_engine.connect() as conn:
        assert conn.execute(text("SELECT 1 FROM alembic_version")).scalar() is not None


def test_migracion_conserva_documentos_reenviados(test_engine):
    Base.metadata.drop_all(test_engine)
    with test_engine.begin() as conn:
        conn.execute(text("DROP TABLE IF EXISTS alembic_version"))

    def migrar(revision):
        subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", revision],
            cwd=Path(__file__).resolve().parents[1], check=True,
            env={**os.environ, "DATABASE_URL": get_settings().test_database_url},
            capture_output=True,
        )

    migrar("0005")
    with test_engine.begin() as conn:
        conn.execute(text("""
            INSERT INTO alumnos (id, apellido, nombres, dni, email, discapacidad, created_at)
            VALUES (9001, 'Pérez', 'Ana', '30123456', 'migracion@example.com', false, now())
        """))
        conn.execute(text("""
            INSERT INTO convocatorias (id, nombre, anio, activa)
            VALUES (9001, 'Migración', 2026, true)
        """))
        conn.execute(text("""
            INSERT INTO carreras (id, nombre, codigo, activa)
            VALUES (9001, 'Migración', 'MIG', true)
        """))
        conn.execute(text("""
            INSERT INTO tipos_documentos (id, codigo, nombre, formatos, tamano_maximo_bytes)
            VALUES (9001, 'dni', 'DNI', 'pdf', 10485760),
                   (9002, 'acta', 'Acta', 'pdf', 10485760)
        """))
        conn.execute(text("""
            INSERT INTO solicitudes (id, alumno_id, convocatoria_id, carrera_id,
                                     tipo_ingresante, dni, estado, version, created_at, updated_at)
            VALUES (9001, 9001, 9001, 9001, 'nuevo', '30123456', 'PENDIENTE_ALUMNO', 1, now(), now())
        """))
        conn.execute(text("""
            INSERT INTO documentos (id, solicitud_id, tipo_documento_id, estado,
                                    version, version_vigente_id, updated_at)
            VALUES (9001, 9001, 9001, 'REEMPLAZADO', 2, NULL, now()),
                   (9002, 9001, 9002, 'REEMPLAZADO', 2, 9002, now())
        """))
    migrar("head")
    with test_engine.connect() as conn:
        filas = conn.execute(text("""
            SELECT id, orden, estado FROM documentos ORDER BY id
        """)).all()
        assert filas == [(9001, 1, "RECIBIDO"), (9002, 1, "EN_REVISION")]


def test_migracion_html_preserva_cuerpo_antiguo(test_engine):
    Base.metadata.drop_all(test_engine)
    with test_engine.begin() as conn:
        conn.execute(text("DROP TABLE IF EXISTS alembic_version"))

    def migrar(revision):
        subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", revision],
            cwd=Path(__file__).resolve().parents[1], check=True,
            env={**os.environ, "DATABASE_URL": get_settings().test_database_url},
            capture_output=True,
        )

    migrar("0006")
    with test_engine.begin() as conn:
        conn.execute(text("""
            INSERT INTO alumnos (id, apellido, nombres, dni, email, discapacidad, created_at)
            VALUES (9001, 'Pérez', 'Ana', '30123456', 'migracion@example.com', false, now())
        """))
        conn.execute(text("""
            INSERT INTO convocatorias (id, nombre, anio, activa)
            VALUES (9001, 'Migración', 2026, true)
        """))
        conn.execute(text("""
            INSERT INTO carreras (id, nombre, codigo, activa)
            VALUES (9001, 'Migración', 'MIG', true)
        """))
        conn.execute(text("""
            INSERT INTO solicitudes (id, alumno_id, convocatoria_id, carrera_id,
                                     tipo_ingresante, dni, estado, version, created_at, updated_at)
            VALUES (9001, 9001, 9001, 9001, 'nuevo', '30123456', 'PENDIENTE_ALUMNO', 1, now(), now())
        """))
        conn.execute(text("""
            INSERT INTO notificaciones (solicitud_id, evento, canal, destinatario,
                                        estado, asunto, cuerpo, intentos,
                                        idempotency_key, created_at)
            VALUES (9001, 'APROBADA', 'email', 'migracion@example.com',
                    'PENDIENTE', 'Aprobada', 'Texto histórico', 0,
                    'historica-html-0007', now())
        """))

    migrar("head")
    with test_engine.connect() as conn:
        asunto, cuerpo, html = conn.execute(text(
            "SELECT asunto, cuerpo, cuerpo_html FROM plantillas_email WHERE evento='APROBADA'"
        )).one()
        assert asunto and cuerpo and html is None
        cuerpo, html = conn.execute(text(
            "SELECT cuerpo, cuerpo_html FROM notificaciones WHERE idempotency_key='historica-html-0007'"
        )).one()
        assert (cuerpo, html) == ("Texto histórico", None)

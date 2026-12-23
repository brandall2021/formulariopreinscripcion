import os
import subprocess
import sys
from pathlib import Path
import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
import app.main  # noqa: F401 — registra los 15 modelos en Base.metadata
from app.infra.config import get_settings
from app.infra.db import Base

TABLAS = {
    "alumnos", "auditorias", "consentimientos", "convocatorias", "carreras",
    "documento_versiones", "documentos", "historial_estados", "notificaciones",
    "observaciones", "otp_codigos", "requisitos_documentales", "solicitudes",
    "tipos_documentos", "usuarios", "eliminaciones_alumnos",
    "materias", "bloques", "bloques_materias_horarios", "bloques_cupos_incrementos",
    "transferencias_bloque", "auditorias_operaciones",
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
    activo = next(
        column for column in inspect(test_engine).get_columns("alumnos")
        if column["name"] == "activo"
    )
    assert activo["nullable"] is False
    assert str(activo["default"]).lower() in ("true", "1")
    indices_alumnos = inspect(test_engine).get_indexes("alumnos")
    assert any(index["column_names"] == ["activo"] for index in indices_alumnos)
    columnas_purga = {
        column["name"] for column in inspect(test_engine).get_columns("eliminaciones_alumnos")
    }
    assert columnas_purga == {
        "id", "alumno_id", "actor", "estado", "intentos",
        "ultimo_error_code", "created_at", "updated_at", "completed_at",
    }
    indices_purga = inspect(test_engine).get_indexes("eliminaciones_alumnos")
    assert any(
        index["column_names"] == ["estado", "created_at"] for index in indices_purga
    )
    assert any(index["column_names"] == ["alumno_id"] for index in indices_purga)
    assert inspect(test_engine).get_foreign_keys("eliminaciones_alumnos") == []
    with test_engine.connect() as conn:
        assert conn.execute(text("SELECT 1 FROM alembic_version")).scalar() is not None


def _migrar(revision):
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", revision],
        cwd=Path(__file__).resolve().parents[1], check=True,
        env={**os.environ, "DATABASE_URL": get_settings().test_database_url},
        capture_output=True,
    )


def _desmigrar(revision):
    subprocess.run(
        [sys.executable, "-m", "alembic", "downgrade", revision],
        cwd=Path(__file__).resolve().parents[1], check=True,
        env={**os.environ, "DATABASE_URL": get_settings().test_database_url},
        capture_output=True,
    )


def _preparar_migracion(test_engine, revision):
    Base.metadata.drop_all(test_engine)
    with test_engine.begin() as conn:
        conn.execute(text("DROP TABLE IF EXISTS alembic_version"))
    _migrar(revision)


def _insertar_solicitud_9001(conn):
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


def test_migracion_conserva_documentos_reenviados(test_engine):
    _preparar_migracion(test_engine, "0005")
    with test_engine.begin() as conn:
        _insertar_solicitud_9001(conn)
        conn.execute(text("""
            INSERT INTO tipos_documentos (id, codigo, nombre, formatos, tamano_maximo_bytes)
            VALUES (9001, 'dni', 'DNI', 'pdf', 10485760),
                   (9002, 'acta', 'Acta', 'pdf', 10485760)
        """))
        conn.execute(text("""
            INSERT INTO documentos (id, solicitud_id, tipo_documento_id, estado,
                                    version, version_vigente_id, updated_at)
            VALUES (9001, 9001, 9001, 'REEMPLAZADO', 2, NULL, now()),
                   (9002, 9001, 9002, 'REEMPLAZADO', 2, 9002, now())
        """))
    _migrar("head")
    with test_engine.connect() as conn:
        filas = conn.execute(text("""
            SELECT id, orden, estado FROM documentos ORDER BY id
        """)).all()
        assert filas == [(9001, 1, "RECIBIDO"), (9002, 1, "EN_REVISION")]


def test_migracion_html_preserva_cuerpo_antiguo(test_engine):
    _preparar_migracion(test_engine, "0006")
    with test_engine.begin() as conn:
        _insertar_solicitud_9001(conn)
        conn.execute(text("""
            INSERT INTO notificaciones (solicitud_id, evento, canal, destinatario,
                                        estado, asunto, cuerpo, intentos,
                                        idempotency_key, created_at)
            VALUES (9001, 'APROBADA', 'email', 'migracion@example.com',
                    'PENDIENTE', 'Aprobada', 'Texto histórico', 0,
                    'historica-html-0007', now())
        """))

    _migrar("head")
    with test_engine.connect() as conn:
        asunto, cuerpo, html = conn.execute(text(
            "SELECT asunto, cuerpo, cuerpo_html FROM plantillas_email WHERE evento='APROBADA'"
        )).one()
        assert asunto and cuerpo and html is None
        cuerpo, html = conn.execute(text(
            "SELECT cuerpo, cuerpo_html FROM notificaciones WHERE idempotency_key='historica-html-0007'"
        )).one()
        assert (cuerpo, html) == ("Texto histórico", None)


def test_migracion_crea_bloques_horarios_cupos_y_relacion_solicitud(test_engine):
    _preparar_migracion(test_engine, "head")
    with test_engine.begin() as conn:
        conn.execute(text("""
            INSERT INTO alumnos (id, apellido, nombres, dni, email, discapacidad, created_at)
            VALUES (9101, 'Pérez', 'Ana', '30910001', 'bloques@example.com', false, now())
        """))
        conn.execute(text("""
            INSERT INTO convocatorias (id, nombre, anio, activa)
            VALUES (9101, 'Convocatoria bloques', 2026, true)
        """))
        conn.execute(text("""
            INSERT INTO carreras (id, nombre, codigo, activa)
            VALUES (9101, 'Ingeniería', 'ING9101', true)
        """))
        conn.execute(text("""
            INSERT INTO usuarios (id, email, password_hash, rol, activo)
            VALUES (9101, 'actor@example.com', NULL, 'ADMIN', true)
        """))
        conn.execute(text("""
            INSERT INTO materias (id, nombre, activa)
            VALUES (9101, 'Matemática', true)
        """))
        conn.execute(text("""
            INSERT INTO bloques (id, convocatoria_id, carrera_id, nombre, cupo_inicial, activo)
            VALUES (9101, 9101, 9101, 'Turno mañana', 30, true)
        """))
        conn.execute(text("""
            INSERT INTO bloques_materias_horarios
                (id, bloque_id, materia_id, dia_semana, hora_inicio, hora_fin)
            VALUES (9101, 9101, 9101, 1, '08:00', '10:00')
        """))
        conn.execute(text("""
            INSERT INTO bloques_cupos_incrementos
                (id, bloque_id, fecha, cantidad, actor_usuario_id, idempotency_key, created_at)
            VALUES (9101, 9101, '2026-12-22', 5, 9101, 'cupo-9101', now())
        """))
        conn.execute(text("""
            INSERT INTO bloques_cupos_incrementos
                (id, bloque_id, fecha, cantidad, actor_usuario_id, idempotency_key, created_at)
            VALUES (9102, 9101, '2026-12-23', 3, 9101, 'cupo-9102', now())
        """))
        conn.execute(text("""
            INSERT INTO solicitudes
                (id, alumno_id, convocatoria_id, carrera_id, bloque_id,
                 tipo_ingresante, dni, estado, version, created_at, updated_at)
            VALUES (9101, 9101, 9101, 9101, NULL,
                    'nuevo', '30910001', 'BORRADOR', 1, now(), now())
        """))

    with test_engine.connect() as conn:
        assert conn.execute(text("""
            SELECT b.nombre, c.nombre, m.nombre, h.dia_semana
            FROM bloques b
            JOIN carreras c ON c.id = b.carrera_id
            JOIN bloques_materias_horarios h ON h.bloque_id = b.id
            JOIN materias m ON m.id = h.materia_id
        """)).one() == ("Turno mañana", "Ingeniería", "Matemática", 1)
        assert conn.execute(text(
            "SELECT SUM(cantidad) FROM bloques_cupos_incrementos WHERE bloque_id = 9101"
        )).scalar_one() == 8
        assert conn.execute(text(
            "SELECT bloque_id FROM solicitudes WHERE id = 9101"
        )).scalar_one() is None
        indices_solicitudes = inspect(test_engine).get_indexes("solicitudes")
        assert any(
            index["column_names"] == ["bloque_id", "estado"]
            for index in indices_solicitudes
        )
        indices_bloques = inspect(test_engine).get_indexes("bloques")
        assert any(
            index["column_names"] == ["convocatoria_id", "activo"]
            for index in indices_bloques
        )

    for cantidad, incremento_id, key in ((0, 9103, "cupo-9103"), (-2, 9104, "cupo-9104")):
        with pytest.raises(IntegrityError):
            with test_engine.begin() as conn:
                conn.execute(text("""
                    INSERT INTO bloques_cupos_incrementos
                        (id, bloque_id, fecha, cantidad, actor_usuario_id,
                         idempotency_key, created_at)
                    VALUES (:id, 9101, '2026-12-24', :cantidad, 9101, :key, now())
                """), {"id": incremento_id, "cantidad": cantidad, "key": key})

    with pytest.raises(IntegrityError):
        with test_engine.begin() as conn:
            conn.execute(text("""
                INSERT INTO bloques_materias_horarios
                    (id, bloque_id, materia_id, dia_semana, hora_inicio, hora_fin)
                VALUES (9105, 9101, 9101, 2, '10:00', '12:00')
            """))
    with pytest.raises(IntegrityError):
        with test_engine.begin() as conn:
            conn.execute(text("""
                INSERT INTO bloques_cupos_incrementos
                    (id, bloque_id, fecha, cantidad, actor_usuario_id, idempotency_key, created_at)
                VALUES (9106, 9101, '2026-12-25', 3, 9101, 'cupo-9101', now())
            """))


def test_migracion_preserva_relaciones_historicas_y_es_reversible(test_engine):
    _preparar_migracion(test_engine, "0009")
    with test_engine.begin() as conn:
        _insertar_solicitud_9001(conn)

    _migrar("head")
    with test_engine.connect() as conn:
        assert conn.execute(text("""
            SELECT s.id, s.convocatoria_id, c.nombre
            FROM solicitudes s
            JOIN convocatorias c ON c.id = s.convocatoria_id
            WHERE s.id = 9001
        """)).one() == (9001, 9001, "Migración")
        assert inspect(test_engine).get_indexes("solicitudes")
        assert any(
            index["column_names"] == ["bloque_id", "estado"]
            for index in inspect(test_engine).get_indexes("solicitudes")
        )

    _desmigrar("0009")
    tablas = set(inspect(test_engine).get_table_names())
    assert {"materias", "bloques", "bloques_materias_horarios",
            "bloques_cupos_incrementos"} & tablas == set()
    assert "bloque_id" not in {
        column["name"] for column in inspect(test_engine).get_columns("solicitudes")
    }
    with test_engine.connect() as conn:
        assert conn.execute(text("""
            SELECT s.id, s.convocatoria_id, c.nombre
            FROM solicitudes s
            JOIN convocatorias c ON c.id = s.convocatoria_id
            WHERE s.id = 9001
        """)).one() == (9001, 9001, "Migración")


def test_migracion_0011_reconcilia_activas_duplicadas(test_engine):
    _preparar_migracion(test_engine, "0010")
    with test_engine.begin() as conn:
        conn.execute(text("""
            INSERT INTO convocatorias (id, nombre, anio, activa)
            VALUES (9201, 'Activa antigua', 2026, true),
                   (9202, 'Activa nueva', 2027, true)
        """))
    _migrar("head")
    with test_engine.connect() as conn:
        assert conn.execute(text(
            "SELECT id FROM convocatorias WHERE activa = TRUE"
        )).all() == [(9202,)]


def test_migracion_0012_es_reversible_y_preserva_solicitudes(test_engine):
    _preparar_migracion(test_engine, "0011")
    with test_engine.begin() as conn:
        _insertar_solicitud_9001(conn)

    _migrar("head")
    assert {"transferencias_bloque", "auditorias_operaciones"} <= {
        *inspect(test_engine).get_table_names()
    }
    _desmigrar("0011")
    assert {"transferencias_bloque", "auditorias_operaciones"}.isdisjoint(
        inspect(test_engine).get_table_names()
    )
    with test_engine.connect() as conn:
        assert conn.execute(text(
            "SELECT id, convocatoria_id FROM solicitudes WHERE id = 9001"
        )).one() == (9001, 9001)

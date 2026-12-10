import logging
from contextlib import nullcontext
from datetime import datetime, timedelta
from threading import Event, Thread
import time

from minio.error import S3Error
import jwt
import pytest
from sqlalchemy.orm import sessionmaker
from httpx import ASGITransport, AsyncClient

from app.alumnos.models import Alumno
from app.auditorias.models import Auditoria, Observacion
from app.auth.models import OtpCodigo, Usuario
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.consentimientos.models import Consentimiento
from app.documentos.models import Documento, DocumentoVersion
from app.historial.models import HistorialEstado
from app.infra.storage import ObjectStore
from app.infra.config import get_settings
from app.infra.db import get_db
from app.main import app
from app.notificaciones.models import Notificacion
from app.solicitudes.models import Solicitud
from app.alumnos.purge_models import PurgaAlumno
from app.alumnos.purge_service import procesar_purga, solicitar_purga
from worker.tasks import purgar_alumno


class FakeStore:
    def __init__(self, fail_on: str | None = None):
        self.deleted: list[str] = []
        self.fail_on = fail_on

    def delete_object(self, key: str) -> None:
        self.deleted.append(key)
        if key == self.fail_on:
            raise RuntimeError(f"failed for {key} 30111222 alumno@example.com")


class FakeS3Error(S3Error):
    def __init__(self, code: str):
        super().__init__(None, code, code, None, None, None)


class FakeMinioClient:
    def __init__(self, error: Exception | None = None, versions=None):
        self.error = error
        self.removed: list[tuple[str, str]] = []
        self.removed_versions: list[tuple[str, str, str]] = []
        self.versions = list(versions or [])
        self.versioning_enabled = any(version.version_id for version in self.versions)

    def list_objects(self, bucket: str, prefix: str, recursive: bool, include_version: bool):
        assert include_version is True
        return iter(
            version for version in self.versions
            if version.object_name.startswith(prefix)
        )

    def remove_object(self, bucket: str, key: str, version_id: str | None = None):
        if version_id is None:
            self.removed.append((bucket, key))
        else:
            self.removed_versions.append((bucket, key, version_id))
        if self.error:
            raise self.error
        if version_id is not None:
            self.versions = [
                version for version in self.versions
                if not (
                    version.object_name == key
                    and version.version_id == version_id
                )
            ]
        elif self.versioning_enabled:
            from types import SimpleNamespace

            self.versions.append(SimpleNamespace(
                object_name=key,
                version_id="new-delete-marker",
                is_delete_marker=True,
            ))
        else:
            self.versions = [
                version for version in self.versions if version.object_name != key
            ]


@pytest.fixture
def escenario_purga(db):
    alumno = Alumno(
        apellido="Eliminar",
        nombres="Alumna",
        dni="30.111.222",
        email="alumna@example.com",
        celular="+5491100000000",
    )
    ajeno = Alumno(
        apellido="Conservar",
        nombres="Alumno",
        dni="30999888",
        email="ajeno@example.com",
        celular="+5491100000001",
    )
    convocatoria = Convocatoria(nombre="Purga", anio=2026, activa=True)
    carrera = Carrera(nombre="Contador", codigo="PURGA", activa=True)
    tipo_dni = TipoDocumento(codigo="dni", nombre="DNI")
    auditor = Usuario(
        email="auditor-purga@example.com",
        password_hash=None,
        rol="auditor",
        activo=True,
    )
    db.add_all([alumno, ajeno, convocatoria, carrera, tipo_dni, auditor])
    db.flush()

    solicitud = Solicitud(
        numero="FACE-PURGA-1",
        alumno_id=alumno.id,
        convocatoria_id=convocatoria.id,
        carrera_id=carrera.id,
        tipo_ingresante="nuevo",
        dni=alumno.dni,
        estado="EN_AUDITORIA",
    )
    db.add(solicitud)
    db.flush()
    documento = Documento(
        solicitud_id=solicitud.id,
        tipo_documento_id=tipo_dni.id,
        estado="REEMPLAZADO",
        version=2,
        version_vigente_id=None,
    )
    db.add(documento)
    db.flush()
    versiones = [
        DocumentoVersion(
            documento_id=documento.id,
            numero=1,
            object_key="solicitudes/1/dni/v1.pdf",
            mime="application/pdf",
            bytes=10,
            checksum="a" * 64,
            creado_por=alumno.email,
        ),
        DocumentoVersion(
            documento_id=documento.id,
            numero=2,
            object_key="solicitudes/1/dni/v2.pdf",
            mime="application/pdf",
            bytes=20,
            checksum="b" * 64,
            creado_por=alumno.email,
        ),
    ]
    db.add_all(versiones)
    db.flush()
    documento.version_vigente_id = versiones[1].id
    auditoria = Auditoria(
        solicitud_id=solicitud.id,
        auditor_id=auditor.id,
        resultado="OBSERVADO",
        notas="Nota de auditoría",
    )
    db.add(auditoria)
    db.flush()
    observacion = Observacion(
        auditoria_id=auditoria.id,
        documento_id=documento.id,
        motivo="Falta legibilidad",
    )
    db.add_all([
        observacion,
        Consentimiento(
            alumno_id=alumno.id,
            canal="email",
            aceptado=True,
        ),
        HistorialEstado(
            solicitud_id=solicitud.id,
            estado_anterior="PENDIENTE",
            estado_nuevo="EN_AUDITORIA",
            actor="auditor-purga@example.com",
        ),
        Notificacion(
            solicitud_id=solicitud.id,
            evento="OBSERVADO",
            canal="email",
            destinatario=alumno.email,
            estado="ENVIADA",
            asunto="Documentación observada",
            cuerpo="Revisar documentación",
            intentos=1,
            idempotency_key="purga-notificacion-1",
        ),
        OtpCodigo(
            email=alumno.email,
            hash_codigo="hash-alumno",
            expira_en=datetime.utcnow() + timedelta(minutes=10),
        ),
        OtpCodigo(
            email=ajeno.email,
            hash_codigo="hash-ajeno",
            expira_en=datetime.utcnow() + timedelta(minutes=10),
        ),
    ])
    db.commit()
    return {
        "alumno": alumno,
        "ajeno": ajeno,
        "solicitud": solicitud,
        "documento": documento,
        "versiones": versiones,
        "auditoria": auditoria,
        "observacion": observacion,
    }


def _solicitar(db, escenario):
    return solicitar_purga(
        db,
        escenario["alumno"].id,
        escenario["alumno"].dni,
        "admin@example.com",
    )


def test_purga_elimina_todas_las_versiones_y_relaciones(db, escenario_purga):
    op = _solicitar(db, escenario_purga)
    store = FakeStore()
    alumno_id = escenario_purga["alumno"].id
    ajeno_id = escenario_purga["ajeno"].id
    expected_keys = [version.object_key for version in escenario_purga["versiones"]]

    actualizada = procesar_purga(op.id, db, store)

    assert sorted(store.deleted) == sorted(expected_keys)
    assert db.get(Alumno, alumno_id) is None
    assert db.get(Alumno, ajeno_id) is not None
    for model in (
        Solicitud, Documento, DocumentoVersion, Auditoria, Observacion,
        Consentimiento, HistorialEstado, Notificacion,
    ):
        assert db.query(model).count() == 0
    assert db.query(OtpCodigo).filter_by(email="alumna@example.com").count() == 0
    assert db.query(OtpCodigo).filter_by(email="ajeno@example.com").count() == 1
    assert actualizada.estado == "COMPLETADA"
    assert actualizada.alumno_id is None


def test_purga_reintenta_si_falla_un_objeto_y_no_borra_postgres(
    db, escenario_purga
):
    op = _solicitar(db, escenario_purga)
    failing_key = escenario_purga["versiones"][1].object_key
    store = FakeStore(fail_on=failing_key)

    with pytest.raises(RuntimeError):
        procesar_purga(op.id, db, store)

    db.refresh(op)
    assert op.estado == "REINTENTABLE"
    assert db.get(Alumno, escenario_purga["alumno"].id).activo is False
    assert db.query(Solicitud).count() == 1
    assert db.query(DocumentoVersion).count() == 2


def test_purga_idempotente_si_objeto_ya_no_existe(db, escenario_purga):
    op = _solicitar(db, escenario_purga)
    alumno_id = escenario_purga["alumno"].id

    actualizada = procesar_purga(op.id, db, FakeStore())

    assert actualizada.estado == "COMPLETADA"
    assert db.get(Alumno, alumno_id) is None


def test_purga_redelivery_de_operacion_completada_no_repite_el_borrado(
    db, escenario_purga
):
    op = _solicitar(db, escenario_purga)
    store = FakeStore()
    procesar_purga(op.id, db, store)
    cantidad_borrados = len(store.deleted)

    actualizada = procesar_purga(op.id, db, store)

    assert actualizada.estado == "COMPLETADA"
    assert len(store.deleted) == cantidad_borrados


def test_purga_redelivery_concurrente_no_repite_el_borrado(db, escenario_purga):
    op = _solicitar(db, escenario_purga)
    entered_storage = Event()
    release_storage = Event()
    store_second = FakeStore()
    errors: list[Exception] = []
    session_factory = sessionmaker(bind=db.get_bind(), expire_on_commit=False)

    class BlockingStore(FakeStore):
        def delete_object(self, key: str) -> None:
            super().delete_object(key)
            entered_storage.set()
            if not release_storage.wait(timeout=10):
                raise RuntimeError("test storage timeout")

    store_first = BlockingStore()

    def first_worker():
        with session_factory() as session:
            try:
                procesar_purga(op.id, session, store_first)
            except Exception as exc:
                errors.append(exc)

    thread = Thread(target=first_worker)
    thread.start()
    try:
        assert entered_storage.wait(timeout=10)
        with session_factory() as second_session:
            resultado = procesar_purga(op.id, second_session, store_second)
            assert resultado.estado == "PROCESANDO"
        assert store_second.deleted == []
    finally:
        release_storage.set()
        thread.join(timeout=10)

    assert not thread.is_alive()
    assert errors == []
    db.refresh(op)
    assert op.estado == "COMPLETADA"
    assert len(store_first.deleted) == 2


def test_confirmacion_dni_incorrecta_no_crea_operacion(db, escenario_purga):
    alumno = escenario_purga["alumno"]

    with pytest.raises(ValueError):
        solicitar_purga(db, alumno.id, "30111223", "admin@example.com")

    assert db.get(Alumno, alumno.id).activo is True
    assert db.query(PurgaAlumno).count() == 0


def test_purga_rechaza_otra_operacion_activa(db, escenario_purga):
    alumno = escenario_purga["alumno"]
    primera = solicitar_purga(
        db, alumno.id, alumno.dni, "admin@example.com"
    )

    with pytest.raises(ValueError, match="purga activa"):
        solicitar_purga(db, alumno.id, alumno.dni, "admin@example.com")

    assert db.query(PurgaAlumno).count() == 1
    assert db.get(PurgaAlumno, primera.id).estado == "PENDIENTE"


def test_purga_borra_otp_del_correo_del_alumno(db, escenario_purga):
    op = _solicitar(db, escenario_purga)
    correo_ajeno = escenario_purga["ajeno"].email

    procesar_purga(op.id, db, FakeStore())

    assert db.query(OtpCodigo).filter_by(email="alumna@example.com").count() == 0
    assert db.query(OtpCodigo).filter_by(email=correo_ajeno).count() == 1


def test_purga_borra_documentos_reemplazados_y_todas_sus_versiones(
    db, escenario_purga
):
    op = _solicitar(db, escenario_purga)
    store = FakeStore()

    procesar_purga(op.id, db, store)

    assert set(store.deleted) == {
        "solicitudes/1/dni/v1.pdf",
        "solicitudes/1/dni/v2.pdf",
    }


def test_purga_error_almacenamiento_no_filtra_datos_personales(
    db, escenario_purga, caplog
):
    caplog.set_level(logging.INFO)
    op = _solicitar(db, escenario_purga)
    sensitive = [
        "30111222",
        "alumna@example.com",
        *(version.object_key for version in escenario_purga["versiones"]),
    ]

    with pytest.raises(RuntimeError):
        procesar_purga(
            op.id,
            db,
            FakeStore(fail_on=escenario_purga["versiones"][0].object_key),
        )

    db.refresh(op)
    output = caplog.text + repr(op.ultimo_error_code)
    assert op.ultimo_error_code
    assert all(value not in output for value in sensitive)


def test_purga_conserva_relaciones_hasta_borrar_todos_los_objetos(
    db, escenario_purga
):
    op = _solicitar(db, escenario_purga)

    with pytest.raises(RuntimeError):
        procesar_purga(
            op.id,
            db,
            FakeStore(fail_on=escenario_purga["versiones"][0].object_key),
        )

    for model in (
        Alumno, Solicitud, Documento, DocumentoVersion, Auditoria, Observacion,
        Consentimiento, HistorialEstado, Notificacion,
        OtpCodigo,
    ):
        assert db.query(model).count() >= 1


@pytest.mark.parametrize("code", ["NoSuchKey", "NoSuchObject"])
def test_object_store_trata_objeto_inexistente_como_eliminado(code):
    from types import SimpleNamespace

    store = object.__new__(ObjectStore)
    store.bucket = "test-bucket"
    store.client = FakeMinioClient(
        FakeS3Error(code),
        versions=[SimpleNamespace(
            object_name="missing.pdf",
            version_id=None,
            is_delete_marker=False,
        )],
    )

    store.delete_object("missing.pdf")

    assert store.client.removed == [("test-bucket", "missing.pdf")]


def test_object_store_propaga_error_de_acceso():
    from types import SimpleNamespace

    store = object.__new__(ObjectStore)
    store.bucket = "test-bucket"
    store.client = FakeMinioClient(
        FakeS3Error("AccessDenied"),
        versions=[SimpleNamespace(
            object_name="private.pdf",
            version_id="v1",
            is_delete_marker=False,
        )],
    )

    with pytest.raises(FakeS3Error):
        store.delete_object("private.pdf")


def test_object_store_borra_todas_las_versiones_y_delete_markers():
    from types import SimpleNamespace

    store = object.__new__(ObjectStore)
    store.bucket = "test-bucket"
    store.client = FakeMinioClient(versions=[
        SimpleNamespace(
            object_name="private/student.pdf",
            version_id="version-1",
            is_delete_marker=False,
        ),
        SimpleNamespace(
            object_name="private/student.pdf",
            version_id="version-2",
            is_delete_marker=True,
        ),
        SimpleNamespace(
            object_name="private/student.pdf.backup",
            version_id="sibling-version",
            is_delete_marker=False,
        ),
    ])

    store.delete_object("private/student.pdf")

    assert store.client.removed == []
    assert store.client.removed_versions == [
        ("test-bucket", "private/student.pdf", "version-1"),
        ("test-bucket", "private/student.pdf", "version-2"),
    ]
    assert [
        (version.object_name, version.version_id)
        for version in store.client.versions
    ] == [("private/student.pdf.backup", "sibling-version")]


def test_worker_purga_reintenta_con_backoff_y_marca_agotamiento(
    db, escenario_purga, monkeypatch
):
    from worker import tasks

    op = _solicitar(db, escenario_purga)
    monkeypatch.setattr(tasks, "SessionLocal", lambda: nullcontext(db))
    monkeypatch.setattr(
        "app.infra.storage.ObjectStore",
        lambda _settings: (_ for _ in ()).throw(RuntimeError("credential secret")),
    )
    calls = []

    def fake_retry(**kwargs):
        calls.append(kwargs)
        raise RuntimeError("scheduled retry")

    monkeypatch.setattr(tasks.purgar_alumno, "retry", fake_retry)
    tasks.purgar_alumno.push_request(retries=2)
    try:
        with pytest.raises(RuntimeError, match="scheduled retry"):
            tasks.purgar_alumno.run(str(op.id))
    finally:
        tasks.purgar_alumno.pop_request()

    db.refresh(op)
    assert op.estado == "REINTENTABLE"
    assert op.ultimo_error_code == "WORKER_ERROR"
    assert tasks.purgar_alumno.max_retries == 5
    assert calls[0]["countdown"] == 240
    assert str(calls[0]["exc"]) == "purga reintentable"


def test_worker_error_de_inicio_no_reabre_operacion_que_ya_procesa_otro_worker(
    db, escenario_purga, monkeypatch
):
    from worker import tasks

    op = _solicitar(db, escenario_purga)
    op.estado = "PROCESANDO"
    db.commit()
    monkeypatch.setattr(tasks, "SessionLocal", lambda: nullcontext(db))
    monkeypatch.setattr(
        "app.infra.storage.ObjectStore",
        lambda _settings: (_ for _ in ()).throw(RuntimeError("MinIO unavailable")),
    )
    retry_calls = []

    def fake_retry(**kwargs):
        retry_calls.append(kwargs)
        raise RuntimeError("scheduled retry")

    monkeypatch.setattr(tasks.purgar_alumno, "retry", fake_retry)
    tasks.purgar_alumno.push_request(retries=0)
    try:
        with pytest.raises(RuntimeError, match="scheduled retry"):
            tasks.purgar_alumno.run(str(op.id))
    finally:
        tasks.purgar_alumno.pop_request()

    db.refresh(op)
    assert op.estado == "PROCESANDO"
    assert retry_calls[0]["countdown"] == 60


def test_worker_purga_deja_reintentable_al_agotar_reintentos(
    db, escenario_purga, monkeypatch
):
    from worker import tasks

    op = _solicitar(db, escenario_purga)
    monkeypatch.setattr(tasks, "SessionLocal", lambda: nullcontext(db))
    monkeypatch.setattr(
        "app.infra.storage.ObjectStore",
        lambda _settings: (_ for _ in ()).throw(RuntimeError("private")),
    )
    tasks.purgar_alumno.push_request(retries=5)
    try:
        result = tasks.purgar_alumno.run(str(op.id))
    finally:
        tasks.purgar_alumno.pop_request()

    db.refresh(op)
    assert result["estado"] == "REINTENTABLE"
    assert op.estado == "REINTENTABLE"
    assert op.ultimo_error_code == "REINTENTOS_AGOTADOS"


@pytest.fixture
async def purge_client(db, monkeypatch):
    async def _get_db():
        yield db

    enqueued: list[str] = []

    def delay(operacion_id: str):
        enqueued.append(operacion_id)

    monkeypatch.setattr(purgar_alumno, "delay", delay)
    app.dependency_overrides[get_db] = _get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client, enqueued
    app.dependency_overrides.clear()


def _superadmin_headers(db, role: str = "superadmin"):
    email = get_settings().superadmin_email.strip().lower()
    if db.query(Usuario).filter_by(email=email).first() is None:
        db.add(Usuario(
            email=email,
            password_hash=None,
            rol="superadmin",
            activo=True,
        ))
        db.commit()
    token = jwt.encode(
        {"sub": email, "rol": role, "exp": int(time.time()) + 3600},
        get_settings().secret_key,
        algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_api_superadmin_dni_correcto_crea_y_encola_purga(
    purge_client, db, escenario_purga
):
    client, enqueued = purge_client
    response = await client.post(
        f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion",
        json={"confirmacion_dni": escenario_purga["alumno"].dni},
        headers=_superadmin_headers(db),
    )

    assert response.status_code == 202
    assert response.json()["estado"] == "PENDIENTE"
    assert enqueued == [response.json()["operacion_id"]]
    assert db.get(Alumno, escenario_purga["alumno"].id).activo is False


@pytest.mark.asyncio
async def test_api_dni_incorrecto_no_encola_ni_cambia_estado(
    purge_client, db, escenario_purga
):
    client, enqueued = purge_client
    response = await client.post(
        f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion",
        json={"confirmacion_dni": "30111223"},
        headers=_superadmin_headers(db),
    )

    assert response.status_code == 409
    assert enqueued == []
    assert db.get(Alumno, escenario_purga["alumno"].id).activo is True
    assert db.query(PurgaAlumno).count() == 0


@pytest.mark.asyncio
async def test_api_admin_y_auditor_no_pueden_purgar(
    purge_client, db, escenario_purga
):
    client, enqueued = purge_client
    db.add_all([
        Usuario(
            email="api-admin@example.com", password_hash=None,
            rol="admin", activo=True,
        ),
        Usuario(
            email="api-auditor@example.com", password_hash=None,
            rol="auditor", activo=True,
        ),
    ])
    db.commit()

    for email, role in (
        ("api-admin@example.com", "admin"),
        ("api-auditor@example.com", "auditor"),
    ):
        token = jwt.encode(
            {"sub": email, "rol": role, "exp": int(time.time()) + 3600},
            get_settings().secret_key,
            algorithm="HS256",
        )
        response = await client.post(
            f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion",
            json={"confirmacion_dni": escenario_purga["alumno"].dni},
            headers={"Authorization": f"Bearer {token}"},
        )
        assert response.status_code == 403
        active = await client.get(
            f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion-activa",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert active.status_code == 403
    assert enqueued == []


@pytest.mark.asyncio
async def test_api_alumno_inexistente_devuelve_404(purge_client, db):
    client, enqueued = purge_client
    response = await client.post(
        "/admin/alumnos/999999/eliminacion",
        json={"confirmacion_dni": "30111222"},
        headers=_superadmin_headers(db),
    )

    assert response.status_code == 404
    assert enqueued == []


@pytest.mark.asyncio
async def test_api_rechaza_duplicar_purga_pendiente(
    purge_client, db, escenario_purga
):
    client, enqueued = purge_client
    headers = _superadmin_headers(db)
    path = f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion"
    payload = {"confirmacion_dni": escenario_purga["alumno"].dni}

    first = await client.post(path, json=payload, headers=headers)
    duplicate = await client.post(path, json=payload, headers=headers)

    assert first.status_code == 202
    assert duplicate.status_code == 409
    assert len(enqueued) == 1
    assert db.query(PurgaAlumno).count() == 1


@pytest.mark.asyncio
async def test_api_estado_no_expone_datos_del_alumno(
    purge_client, db, escenario_purga
):
    client, _enqueued = purge_client
    created = await client.post(
        f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion",
        json={"confirmacion_dni": escenario_purga["alumno"].dni},
        headers=_superadmin_headers(db),
    )
    response = await client.get(
        f"/admin/alumnos/eliminaciones/{created.json()['operacion_id']}",
        headers=_superadmin_headers(db),
    )

    assert response.status_code == 200
    assert set(response.json()) == {
        "operacion_id", "estado", "intentos", "created_at",
        "updated_at", "completed_at",
    }
    body = response.text
    assert "alumno_id" not in body
    assert "30111222" not in body
    assert "alumna@example.com" not in body
    assert "solicitudes/1/dni/" not in body
    assert "ultimo_error_code" not in body


@pytest.mark.asyncio
async def test_api_recupera_operacion_activa_sin_exponer_alumno(
    purge_client, db, escenario_purga
):
    client, _enqueued = purge_client
    operation = PurgaAlumno(
        alumno_id=escenario_purga["alumno"].id,
        actor="admin@example.com",
        estado="REINTENTABLE",
        intentos=2,
    )
    db.add(operation)
    db.commit()

    response = await client.get(
        f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion-activa",
        headers=_superadmin_headers(db),
    )

    assert response.status_code == 200
    assert response.json() == {
        "operacion_id": str(operation.id),
        "estado": "REINTENTABLE",
    }
    assert "alumno_id" not in response.text
    assert "alumna@example.com" not in response.text


@pytest.mark.asyncio
async def test_api_consulta_activa_sin_operacion_devuelve_404(
    purge_client, db, escenario_purga
):
    client, _enqueued = purge_client
    response = await client.get(
        f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion-activa",
        headers=_superadmin_headers(db),
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_api_reintento_solo_encola_operacion_reintentable(
    purge_client, db, escenario_purga
):
    client, enqueued = purge_client
    headers = _superadmin_headers(db)
    operation = PurgaAlumno(
        alumno_id=escenario_purga["alumno"].id,
        actor="admin@example.com",
        estado="REINTENTABLE",
        intentos=2,
        ultimo_error_code="ALMACENAMIENTO_ERROR",
    )
    db.add(operation)
    db.commit()

    response = await client.post(
        f"/admin/alumnos/eliminaciones/{operation.id}/reintentar",
        headers=headers,
    )

    assert response.status_code == 202
    assert response.json()["estado"] == "PENDIENTE"
    assert enqueued == [str(operation.id)]
    assert db.get(PurgaAlumno, operation.id).estado == "PENDIENTE"


@pytest.mark.asyncio
@pytest.mark.parametrize("state", ["PENDIENTE", "PROCESANDO", "COMPLETADA"])
async def test_api_rechaza_reintento_si_no_es_reintentable(
    purge_client, db, escenario_purga, state
):
    client, enqueued = purge_client
    operation = PurgaAlumno(
        alumno_id=escenario_purga["alumno"].id,
        actor="admin@example.com",
        estado=state,
        intentos=1,
    )
    db.add(operation)
    db.commit()

    response = await client.post(
        f"/admin/alumnos/eliminaciones/{operation.id}/reintentar",
        headers=_superadmin_headers(db),
    )

    assert response.status_code == 409
    assert enqueued == []


@pytest.mark.asyncio
async def test_api_fallo_broker_marca_reintentable_y_no_expone_error(
    purge_client, db, escenario_purga, monkeypatch
):
    client, _enqueued = purge_client

    def fail_delay(_operation_id):
        raise RuntimeError("broker failed 30111222 alumna@example.com")

    monkeypatch.setattr(purgar_alumno, "delay", fail_delay)
    response = await client.post(
        f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion",
        json={"confirmacion_dni": escenario_purga["alumno"].dni},
        headers=_superadmin_headers(db),
    )

    operation = db.query(PurgaAlumno).one()
    assert response.status_code == 202
    assert response.json()["estado"] == "REINTENTABLE"
    assert operation.estado == "REINTENTABLE"
    assert operation.ultimo_error_code == "BROKER_ERROR"
    assert "broker failed" not in response.text
    assert "30111222" not in response.text
    assert "alumna@example.com" not in response.text


@pytest.mark.asyncio
async def test_api_error_broker_no_reabre_operacion_que_worker_ya_tomo(
    purge_client, db, escenario_purga, monkeypatch
):
    client, _enqueued = purge_client

    def delivered_then_raised(operacion_id: str):
        operation = db.query(PurgaAlumno).filter_by(
            id=operacion_id,
        ).one()
        operation.estado = "PROCESANDO"
        db.commit()
        raise RuntimeError("broker acknowledgement lost")

    monkeypatch.setattr(purgar_alumno, "delay", delivered_then_raised)
    response = await client.post(
        f"/admin/alumnos/{escenario_purga['alumno'].id}/eliminacion",
        json={"confirmacion_dni": escenario_purga["alumno"].dni},
        headers=_superadmin_headers(db),
    )

    operation = db.query(PurgaAlumno).one()
    assert response.status_code == 202
    assert response.json()["estado"] == "PROCESANDO"
    assert operation.estado == "PROCESANDO"

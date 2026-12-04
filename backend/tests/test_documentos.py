import hashlib
from contextlib import contextmanager
from urllib.parse import urlparse

import pytest
from sqlalchemy.orm import Session
import app.main  # noqa: F401 — registra todos los modelos en Base.metadata
from app.alumnos.models import Alumno
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.documentos.models import Documento, DocumentoVersion
from app.documentos.service import (
    quitar_documento,
    registrar_documento,
    validar_documentos_solicitud,
    validar_version,
)
from app.infra.config import Settings
from app.infra.storage import ObjectStore
from app.solicitudes.models import Solicitud

class FakeStore:
    def __init__(self):
        self.objects = {}
    def put_bytes(self, key, data):
        self.objects[key] = data
    def get_bytes(self, key):
        return self.objects[key]
    def exists(self, key):
        return key in self.objects
    def presigned_put(self, key, content_type, expires):
        return f"http://minio/{key}?X-Amz-Expires={expires}"
    def presigned_get(self, key, expires):
        return f"http://minio/{key}?X-Amz-Expires={expires}"


@pytest.fixture
def contexto(db: Session):
    conv = Convocatoria(nombre="2026-doc", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECOD", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                    email="ana-doc@example.com", celular="+5493815555555")
    td = TipoDocumento(codigo="dni", nombre="DNI",
                       formatos="pdf,jpg,png", tamano_maximo_bytes=10485760)
    db.add_all([conv, car, alumno, td])
    db.flush()
    sol = Solicitud(numero="FACE-2026-90001", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni, estado="RECIBIDA")
    db.add(sol)
    db.commit()
    return sol, td, FakeStore()


def test_registro_y_validacion(contexto, db: Session):
    sol, td, store = contexto
    data = b"contenido del dni"
    checksum = hashlib.sha256(data).hexdigest()
    doc = registrar_documento(db, sol.id, td.id, "dni.pdf", "application/pdf",
                              len(data), checksum, "ana-doc@example.com", store)
    assert doc.estado == "RECIBIDO"
    version = db.query(DocumentoVersion).filter_by(documento_id=doc.id).one()
    assert version.object_key == f"solicitudes/{sol.id}/{td.id}/{doc.id}/v1/{sol.dni}-dni.pdf"
    store.put_bytes(version.object_key, data)
    validar_version(db, version.id, store)
    assert db.get(Documento, doc.id).estado == "EN_REVISION"


def test_rechaza_formato_y_tamano(contexto, db: Session):
    sol, td, store = contexto
    with pytest.raises(ValueError, match="formato no permitido"):
        registrar_documento(db, sol.id, td.id, "dni.gif", "image/gif", 10, "x",
                            "ana-doc@example.com", store)
    with pytest.raises(ValueError, match="archivo demasiado grande"):
        registrar_documento(db, sol.id, td.id, "dni.pdf", "application/pdf",
                            10485761, "x", "ana-doc@example.com", store)


def test_checksum_invalido(contexto, db: Session):
    sol, td, store = contexto
    doc = registrar_documento(db, sol.id, td.id, "dni.pdf", "application/pdf",
                              4, "mal checksum", "ana-doc@example.com", store)
    version = db.query(DocumentoVersion).filter_by(documento_id=doc.id).one()
    store.put_bytes(version.object_key, b"abcd")
    with pytest.raises(ValueError, match="checksum"):
        validar_version(db, version.id, store)


def test_urls_prefirmadas_usan_endpoint_publico(monkeypatch):
    endpoints = []

    class FakeMinio:
        def __init__(self, endpoint, **kwargs):
            endpoints.append(endpoint)
            self.endpoint = endpoint

        def bucket_exists(self, bucket):
            return True

        def presigned_put_object(self, bucket, key, expires):
            return f"http://{self.endpoint}/{bucket}/{key}"

        def presigned_get_object(self, bucket, key, expires):
            return f"http://{self.endpoint}/{bucket}/{key}"

    monkeypatch.setattr("app.infra.storage.Minio", FakeMinio)
    settings = Settings(minio_endpoint="minio:9000",
                        minio_public_endpoint="localhost:9000")
    store = ObjectStore(settings)

    assert "minio:9000" in endpoints
    assert "localhost:9000" in endpoints
    assert urlparse(store.presigned_put("clave", "application/pdf", 900)).netloc == "localhost:9000"
    assert urlparse(store.presigned_get("clave", 900)).netloc == "localhost:9000"


def test_worker_transiciona_reenviada_a_en_reauditoria(contexto, db: Session, monkeypatch):
    sol, td, store = contexto
    sol.estado = "REENVIADA"
    db.commit()
    data = b"dni reenviado"
    checksum = hashlib.sha256(data).hexdigest()
    doc = registrar_documento(db, sol.id, td.id, "dni.pdf", "application/pdf",
                              len(data), checksum, "ana-doc@example.com", store)
    version = db.query(DocumentoVersion).filter_by(documento_id=doc.id).one()
    store.put_bytes(version.object_key, data)

    @contextmanager
    def misma_sesion():
        yield db

    monkeypatch.setattr("app.documentos.service.SessionLocal", misma_sesion)
    monkeypatch.setattr("app.infra.storage.ObjectStore", lambda settings: store)

    validar_documentos_solicitud(sol.id)
    assert db.get(Solicitud, sol.id).estado == "EN_REAUDITORIA"


def test_worker_no_revalida_documentos_aprobados(contexto, db: Session, monkeypatch):
    sol, td, store = contexto
    sol.estado = "REENVIADA"
    td_aprobado = TipoDocumento(codigo="constancia", nombre="Constancia")
    db.add(td_aprobado)
    db.flush()

    data_aprobada = b"constancia ya aprobada"
    aprobado = Documento(solicitud_id=sol.id, tipo_documento_id=td_aprobado.id,
                         estado="APROBADO", version=1)
    db.add(aprobado)
    db.flush()
    version_aprobada = DocumentoVersion(
        documento_id=aprobado.id, numero=1, object_key="aprobado.pdf",
        mime="application/pdf", bytes=len(data_aprobada),
        checksum=hashlib.sha256(data_aprobada).hexdigest(), creado_por="auditor")
    db.add(version_aprobada)
    db.flush()
    aprobado.version_vigente_id = version_aprobada.id
    db.commit()
    store.put_bytes(version_aprobada.object_key, data_aprobada)

    data_pendiente = b"documento reenviado"
    pendiente = registrar_documento(
        db, sol.id, td.id, "dni.pdf", "application/pdf", len(data_pendiente),
        hashlib.sha256(data_pendiente).hexdigest(), "ana-doc@example.com", store)
    version_pendiente = db.query(DocumentoVersion).filter_by(
        documento_id=pendiente.id).one()
    store.put_bytes(version_pendiente.object_key, data_pendiente)

    @contextmanager
    def misma_sesion():
        yield db

    monkeypatch.setattr("app.documentos.service.SessionLocal", misma_sesion)
    monkeypatch.setattr("app.infra.storage.ObjectStore", lambda settings: store)

    validar_documentos_solicitud(sol.id)

    assert db.get(Documento, aprobado.id).estado == "APROBADO"
    assert db.get(Documento, aprobado.id).version_vigente_id == version_aprobada.id
    assert db.get(Documento, pendiente.id).estado == "EN_REVISION"
    assert db.get(Solicitud, sol.id).estado == "EN_REAUDITORIA"


def _registrar(db, sol, td, store, nombre="dni.pdf", contenido=b"dni", orden=None):
    return registrar_documento(
        db, sol.id, td.id, nombre, "application/pdf", len(contenido),
        hashlib.sha256(contenido).hexdigest(), "ana-doc@example.com", store,
        contenido=contenido, orden=orden)


def test_varios_archivos_por_requisito(contexto, db: Session):
    sol, td, store = contexto
    primero = _registrar(db, sol, td, store, "frente.pdf", b"frente")
    segundo = _registrar(db, sol, td, store, "dorso.pdf", b"dorso")
    tercero = _registrar(db, sol, td, store, "extra.pdf", b"extra")

    assert (primero.orden, segundo.orden, tercero.orden) == (1, 2, 3)
    assert len({primero.id, segundo.id, tercero.id}) == 3
    claves = {v.object_key for v in db.query(DocumentoVersion).all()}
    assert len(claves) == 3

    with pytest.raises(ValueError, match="máximo 3 archivos"):
        _registrar(db, sol, td, store, "cuarto.pdf", b"cuarto")

    with pytest.raises(ValueError, match="máximo 3 archivos"):
        _registrar(db, sol, td, store, "fuera.pdf", b"fuera", orden=4)


def test_orden_explicito_versiona_el_mismo_archivo(contexto, db: Session):
    sol, td, store = contexto
    doc = _registrar(db, sol, td, store, "dorso.pdf", b"v1", orden=2)
    assert doc.orden == 2

    mismo = _registrar(db, sol, td, store, "dorso.pdf", b"v2", orden=2)

    assert mismo.id == doc.id
    assert mismo.orden == 2
    assert mismo.version == 2
    assert mismo.estado == "RECIBIDO"
    assert db.query(Documento).filter_by(solicitud_id=sol.id).count() == 1
    assert db.query(DocumentoVersion).filter_by(documento_id=doc.id).count() == 2


def test_quitar_documento_libera_el_slot(contexto, db: Session):
    sol, td, store = contexto
    doc = _registrar(db, sol, td, store, "dorso.pdf", b"dorso", orden=1)

    quitar_documento(db, doc.id)

    assert db.get(Documento, doc.id).estado == "REEMPLAZADO"
    nuevo = _registrar(db, sol, td, store, "dorso-nuevo.pdf", b"nuevo", orden=1)
    assert nuevo.id != doc.id
    assert nuevo.orden == 1
    assert nuevo.estado == "RECIBIDO"


def test_alta_sin_orden_reutiliza_el_primer_slot_libre(contexto, db: Session):
    sol, td, store = contexto
    primero = _registrar(db, sol, td, store)
    _registrar(db, sol, td, store)
    _registrar(db, sol, td, store)
    quitar_documento(db, primero.id)

    nuevo = _registrar(db, sol, td, store)

    assert nuevo.orden == 1
    assert nuevo.id != primero.id


def test_quitar_rechaza_documento_con_observacion_pendiente(contexto, db: Session):
    from app.auditorias.models import Auditoria, Observacion
    from app.auth.models import Usuario

    sol, td, store = contexto
    doc = _registrar(db, sol, td, store)
    auditor = Usuario(email="auditor-doc@example.com", password_hash="x",
                      rol="auditor", activo=True)
    db.add(auditor)
    db.flush()
    audit = Auditoria(solicitud_id=sol.id, auditor_id=auditor.id,
                      resultado="OBSERVADO")
    db.add(audit)
    db.flush()
    db.add(Observacion(auditoria_id=audit.id, documento_id=doc.id,
                       motivo="Ilegible"))
    db.commit()

    with pytest.raises(ValueError, match="observaci"):
        quitar_documento(db, doc.id)
    assert db.get(Documento, doc.id).estado == "RECIBIDO"


def test_worker_saltea_documentos_quitados(contexto, db: Session, monkeypatch):
    sol, td, store = contexto
    sol.estado = "REENVIADA"
    db.commit()
    quitado = _registrar(db, sol, td, store)
    quitar_documento(db, quitado.id)

    @contextmanager
    def misma_sesion():
        yield db

    monkeypatch.setattr("app.documentos.service.SessionLocal", misma_sesion)
    monkeypatch.setattr("app.infra.storage.ObjectStore", lambda settings: store)

    validar_documentos_solicitud(sol.id)

    assert db.get(Documento, quitado.id).estado == "REEMPLAZADO"
    assert db.get(Solicitud, sol.id).estado == "EN_REAUDITORIA"


def test_upload_multiarchivo_y_quitar_http(contexto, db: Session):
    import jwt
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.documentos.router import get_store
    from app.documentos.router import router as documentos_router
    from app.infra.config import get_settings
    from app.infra.db import get_db

    sol, td, store = contexto
    sol.estado = "BORRADOR"
    db.commit()

    app = FastAPI()
    app.include_router(documentos_router)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_store] = lambda: store
    client = TestClient(app)
    token = jwt.encode({"sub": "ana-doc@example.com", "exp": 9999999999},
                       get_settings().secret_key, algorithm="HS256")
    headers = {"Authorization": f"Bearer {token}"}

    def subir(orden, nombre):
        return client.post(
            "/documentos/upload",
            data={"solicitud_id": str(sol.id), "tipo_documento_id": str(td.id),
                  "orden": str(orden)},
            files={"archivo": (nombre, b"dni", "application/pdf")},
            headers=headers)

    r2 = subir(2, "dorso.pdf")
    assert r2.status_code == 200
    doc2 = r2.json()["documento_id"]
    assert db.get(Documento, doc2).orden == 2
    assert subir(1, "frente.pdf").status_code == 200
    assert subir(4, "extra.pdf").status_code == 422

    quitar = client.post(f"/documentos/{doc2}/quitar", headers=headers)
    assert quitar.status_code == 200
    assert db.get(Documento, doc2).estado == "REEMPLAZADO"
    assert subir(2, "dorso-nuevo.pdf").status_code == 200

    sol.estado = "PENDIENTE_ALUMNO"
    db.commit()
    activo = db.query(Documento).filter_by(
        solicitud_id=sol.id, tipo_documento_id=td.id, orden=1).one()
    assert client.post(f"/documentos/{activo.id}/quitar",
                       headers=headers).status_code == 409

    sol.estado = "RECIBIDA"
    db.commit()
    presignado = client.post("/documentos/upload-url", json={
        "solicitud_id": sol.id, "tipo_documento_id": td.id,
        "filename": "dni.pdf", "content_type": "application/pdf",
        "size": 3, "checksum": hashlib.sha256(b"dni").hexdigest(),
        "orden": 1,
    }, headers=headers)
    assert presignado.status_code == 409


def test_contexto_carga_devuelve_todos_los_archivos(contexto, db: Session):
    import jwt
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.documentos.router import get_store
    from app.infra.config import get_settings
    from app.infra.db import get_db
    from app.solicitudes.router import router as solicitudes_router

    sol, td, store = contexto
    _registrar(db, sol, td, store, "frente.pdf", b"frente")
    _registrar(db, sol, td, store, "dorso.pdf", b"dorso")

    app = FastAPI()
    app.include_router(solicitudes_router)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_store] = lambda: store
    client = TestClient(app)
    token = jwt.encode({"sub": "ana-doc@example.com", "exp": 9999999999},
                       get_settings().secret_key, algorithm="HS256")

    respuesta = client.get(f"/solicitudes/{sol.id}/carga",
                           headers={"Authorization": f"Bearer {token}"})

    assert respuesta.status_code == 200
    datos = respuesta.json()
    assert datos["cargados"] == [td.id]
    assert [(a["orden"], a["version"], a["nombre"]) for a in datos["archivos"]] == [
        (1, 1, "DNI"), (2, 1, "DNI")]

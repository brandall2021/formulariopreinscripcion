import hashlib
from contextlib import contextmanager
from urllib.parse import urlparse

import pytest
from sqlalchemy.orm import Session
from app.alumnos.models import Alumno
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.documentos.models import Documento, DocumentoVersion
from app.documentos.service import (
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
    assert version.object_key == f"solicitudes/{sol.id}/{td.id}/v1/{sol.dni}-dni.pdf"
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

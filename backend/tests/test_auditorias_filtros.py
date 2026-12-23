import json
from datetime import datetime

import jwt
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.orm import Session

from app.alumnos.models import Alumno
from app.auditorias.models import Auditoria
from app.auditorias.router import router
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria, TipoDocumento
from app.documentos.models import Documento
from app.infra.config import get_settings
from app.infra.db import get_db
from app.solicitudes.models import Solicitud


def _headers(rol: str = "auditor") -> dict[str, str]:
    token = jwt.encode(
        {"sub": "auditor@face.unt.edu.ar", "rol": rol},
        get_settings().secret_key, algorithm="HS256",
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
async def client(db: Session):
    db.add(Usuario(email="auditor@face.unt.edu.ar", password_hash="x",
                   rol="auditor", activo=True))
    db.commit()

    async def _get_db():
        yield db

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = _get_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        yield http
    app.dependency_overrides.clear()


@pytest.fixture
def escenario(db: Session):
    conv = Convocatoria(nombre="2026-filtros", anio=2026, activa=True)
    sistemas = Carrera(nombre="Sistemas", codigo="SISF", activa=True)
    economia = Carrera(nombre="Economía", codigo="ECOF", activa=True)
    td = TipoDocumento(codigo="dnif", nombre="DNI")
    auditor = db.query(Usuario).filter_by(email="auditor@face.unt.edu.ar").one()
    ana = Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                 email="ana-filtros@example.com")
    luis = Alumno(apellido="Gómez", nombres="Luis", dni="32123456",
                  email="luis-filtros@example.com")
    db.add_all([conv, sistemas, economia, td, ana, luis])
    db.flush()
    sol_ana = Solicitud(numero="FACE-2026-80001", alumno_id=ana.id,
                        convocatoria_id=conv.id, carrera_id=sistemas.id,
                        tipo_ingresante="nuevo", dni=ana.dni, estado="DOCUMENTACION_APROBADA")
    sol_luis = Solicitud(numero="FACE-2026-80002", alumno_id=luis.id,
                         convocatoria_id=conv.id, carrera_id=economia.id,
                         tipo_ingresante="nuevo", dni=luis.dni, estado="RECHAZADA")
    db.add_all([sol_ana, sol_luis])
    db.flush()
    doc_ana = Documento(solicitud_id=sol_ana.id, tipo_documento_id=td.id,
                        estado="APROBADO", version=1, version_vigente_id=1)
    doc_luis = Documento(solicitud_id=sol_luis.id, tipo_documento_id=td.id,
                         estado="RECHAZADO", version=1, version_vigente_id=2)
    db.add_all([doc_ana, doc_luis])
    db.flush()
    db.add_all([
        Auditoria(solicitud_id=sol_ana.id, auditor_id=auditor.id, resultado="APROBADA",
                  fecha=datetime(2026, 12, 1, 15, 0),
                  notas=json.dumps([{"documento_id": doc_ana.id, "version": 1,
                                     "resultado": "APROBADO"}])),
        Auditoria(solicitud_id=sol_luis.id, auditor_id=auditor.id, resultado="RECHAZADA",
                  fecha=datetime(2026, 12, 2, 15, 0),
                  notas=json.dumps([{"documento_id": doc_luis.id, "version": 1,
                                     "resultado": "RECHAZADO", "motivo": "Foto ilegible"}])),
    ])
    db.commit()
    return {"sistemas": sistemas, "economia": economia,
            "ana": ana, "luis": luis, "sol_ana": sol_ana, "sol_luis": sol_luis}


@pytest.mark.asyncio
async def test_aprobaciones_sin_filtros_devuelve_todo(client, escenario):
    r = await client.get("/auditorias/aprobaciones", headers=_headers())
    assert r.status_code == 200
    assert [fila["resultado"] for fila in r.json()] == ["RECHAZADO", "APROBADO"]


@pytest.mark.asyncio
async def test_aprobaciones_filtra_por_resultado_carrera_texto_y_fecha(client, escenario):
    r = await client.get("/auditorias/aprobaciones?resultado=RECHAZADO", headers=_headers())
    assert [fila["alumno"] for fila in r.json()] == ["Gómez, Luis"]

    r = await client.get(
        f"/auditorias/aprobaciones?carrera_id={escenario['sistemas'].id}",
        headers=_headers())
    assert [fila["alumno"] for fila in r.json()] == ["Pérez, Ana"]

    r = await client.get("/auditorias/aprobaciones?q=luis", headers=_headers())
    assert [fila["alumno"] for fila in r.json()] == ["Gómez, Luis"]

    r = await client.get("/auditorias/aprobaciones?q=FACE-2026-80001", headers=_headers())
    assert [fila["alumno"] for fila in r.json()] == ["Pérez, Ana"]

    r = await client.get("/auditorias/aprobaciones?desde=2026-12-02&hasta=2026-12-02",
                         headers=_headers())
    assert [fila["alumno"] for fila in r.json()] == ["Gómez, Luis"]


@pytest.mark.asyncio
async def test_aprobaciones_valida_filtros(client, escenario):
    assert (await client.get("/auditorias/aprobaciones?resultado=OTRO",
                             headers=_headers())).status_code == 422
    assert (await client.get("/auditorias/aprobaciones?desde=2026-12-10&hasta=2026-12-01",
                             headers=_headers())).status_code == 422


@pytest.mark.asyncio
async def test_listado_csv_respeta_el_filtro_de_texto(client, escenario):
    r = await client.get("/auditorias/listado.csv?q=luis", headers=_headers())
    assert r.status_code == 200
    texto = r.text
    assert "Gómez" in texto
    assert "Pérez" not in texto


@pytest.mark.asyncio
async def test_listado_exportaciones_conserva_filtros_permisos_y_nombres(client, escenario):
    params = {
        "convocatoria_id": escenario["sol_ana"].convocatoria_id,
        "carrera_id": escenario["sistemas"].id,
        "estado": "DOCUMENTACION_APROBADA",
        "q": "ana",
    }
    csv_response = await client.get("/auditorias/listado.csv", params=params,
                                    headers=_headers())
    assert csv_response.status_code == 200
    assert 'filename="listado-auditoria.csv"' in csv_response.headers["content-disposition"]
    assert "Estado documento" in csv_response.text
    for extension, media_type in (
        ("xlsx", "spreadsheetml"),
        ("pdf", "application/pdf"),
    ):
        response = await client.get(f"/auditorias/listado.{extension}",
                                    params=params, headers=_headers())
        assert response.status_code == 200
        assert extension in response.headers["content-disposition"]
        assert media_type in response.headers["content-type"]

    denied = await client.get("/auditorias/listado.xlsx",
                              params=params, headers=_headers("alumno"))
    assert denied.status_code in (401, 403)

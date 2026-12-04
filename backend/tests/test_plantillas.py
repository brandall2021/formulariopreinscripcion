import time

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.alumnos.models import Alumno
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria
from app.infra import email as email_module
from app.infra.config import Settings, get_settings
from app.infra.db import get_db
from app.main import app
from app.notificaciones import templates
from app.notificaciones.events import publicar_evento
from app.notificaciones.models import Notificacion, PlantillaEmail
from app.notificaciones.service import enviar_notificacion
from app.notificaciones.plantillas import (
    construir_mensaje, construir_mensaje_completo, placeholders_desconocidos,
    renderizar_mensaje,
)
from app.solicitudes.models import Solicitud


def _token(email: str, rol: str | None = "admin") -> str:
    payload = {"sub": email, "exp": int(time.time()) + 3600}
    if rol:
        payload["rol"] = rol
    return jwt.encode(payload, get_settings().secret_key, algorithm="HS256")


def _headers(email: str = "admin@face.unt.edu.ar", rol: str | None = "admin") -> dict[str, str]:
    return {"Authorization": f"Bearer {_token(email, rol)}"}


@pytest.fixture
async def client(db):
    db.add_all([
        Usuario(email="admin@face.unt.edu.ar", password_hash=None, rol="admin", activo=True),
        Usuario(email="auditor@face.unt.edu.ar", password_hash=None, rol="auditor", activo=True),
    ])
    db.commit()

    async def _get_db():
        yield db

    app.dependency_overrides[get_db] = _get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as http:
        yield http
    app.dependency_overrides.clear()


@pytest.fixture
def escenario(db):
    conv = Convocatoria(nombre="2026", anio=2026, activa=True)
    car = Carrera(nombre="Contador Público", codigo="CP", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                    email="ana@example.com")
    db.add_all([conv, car, alumno])
    db.flush()
    sol = Solicitud(numero="FACE-2026-00001", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni,
                    estado="PENDIENTE_ALUMNO")
    db.add(sol)
    db.commit()
    return alumno, sol


def test_sin_plantilla_guardada_usa_el_texto_actual(db, escenario):
    alumno, sol = escenario
    asunto, cuerpo = construir_mensaje(
        db, "OBSERVADA", alumno.nombres, sol.numero,
        {"observaciones": [{"nombre": "DNI", "motivo": "ilegible"}]})

    assert asunto == "Observaciones en su documentación – Preinscripción FACE"
    assert "1. DNI: ilegible" in cuerpo
    assert templates.URL_PORTAL in cuerpo
    assert sol.numero in cuerpo


def test_plantilla_guardada_reemplaza_variables(db, escenario):
    alumno, sol = escenario
    db.add(PlantillaEmail(
        evento="APROBADA",
        asunto="Aprobada {{solicitud_numero}}",
        cuerpo="Hola {{alumno_nombre}}, entrá a {{url_portal}}.",
        updated_by="admin@face.unt.edu.ar",
    ))
    db.commit()

    asunto, cuerpo = construir_mensaje(db, "APROBADA", alumno.nombres, sol.numero, {})

    assert asunto == f"Aprobada {sol.numero}"
    assert cuerpo == f"Hola Ana, entrá a {templates.URL_PORTAL}."


def test_placeholders_desconocidos_detecta_errores():
    assert placeholders_desconocidos("Hola {{alumno_nombre}}") == []
    assert placeholders_desconocidos("Hola {{nombre_malo}}") == ["nombre_malo"]


def test_el_envio_de_eventos_usa_la_plantilla_editada(db, escenario):
    alumno, sol = escenario
    db.add(PlantillaEmail(
        evento="APROBADA",
        asunto="Asunto propio",
        cuerpo="Cuerpo propio para {{alumno_nombre}}",
        updated_by="admin@face.unt.edu.ar",
    ))
    db.commit()

    ids = publicar_evento(db, sol.id, "APROBADA", {})

    from app.notificaciones.models import Notificacion
    fila = db.get(Notificacion, ids[0])
    assert fila.asunto == "Asunto propio"
    assert fila.cuerpo == "Cuerpo propio para Ana"


@pytest.mark.asyncio
async def test_listado_y_edicion_de_plantillas_exige_admin(client, db):
    assert (await client.get("/admin/plantillas")).status_code == 401
    assert (await client.get(
        "/admin/plantillas", headers=_headers("auditor@face.unt.edu.ar", "auditor")
    )).status_code == 403

    listado = await client.get("/admin/plantillas", headers=_headers())
    assert listado.status_code == 200
    data = listado.json()
    assert [p["evento"] for p in data["plantillas"]] == ["OBSERVADA", "APROBADA", "RECHAZADA"]
    assert "{{alumno_nombre}}" in data["plantillas"][0]["cuerpo"]
    assert data["plantillas"][0]["cuerpo_html"] is None
    assert {v["nombre"] for v in data["variables"]} >= {"alumno_nombre", "url_portal"}

    guardado = await client.put(
        "/admin/plantillas/APROBADA",
        json={"asunto": "Nuevo asunto", "cuerpo": "Hola {{alumno_nombre}}"},
        headers=_headers(),
    )
    assert guardado.status_code == 200
    assert guardado.json()["asunto"] == "Nuevo asunto"
    assert guardado.json()["cuerpo_html"] is None
    assert guardado.json()["updated_by"] == "admin@face.unt.edu.ar"
    assert db.query(PlantillaEmail).filter_by(evento="APROBADA").one().asunto == "Nuevo asunto"
    assert db.query(PlantillaEmail).filter_by(evento="APROBADA").one().cuerpo_html is None


@pytest.mark.asyncio
async def test_edicion_de_plantilla_valida_contenido(client, db):
    invalido = await client.put(
        "/admin/plantillas/APROBADA",
        json={"asunto": "Hola", "cuerpo": "Valor {{variable_inexistente}}"},
        headers=_headers(),
    )
    assert invalido.status_code == 422

    vacio = await client.put(
        "/admin/plantillas/APROBADA",
        json={"asunto": "   ", "cuerpo": "Texto"},
        headers=_headers(),
    )
    assert vacio.status_code == 422

    desconocido = await client.put(
        "/admin/plantillas/OTRO",
        json={"asunto": "Hola", "cuerpo": "Texto"},
        headers=_headers(),
    )
    assert desconocido.status_code == 404


@pytest.mark.asyncio
async def test_html_guardado_deriva_texto_y_preview_usa_mismo_render_que_envio(client, db):
    respuesta = await client.put(
        "/admin/plantillas/APROBADA", headers=_headers(),
        json={"asunto": "  Hola {{alumno_nombre}}  ", "cuerpo": "ignorar este texto",
              "cuerpo_html": "<p>Hola <strong>{{alumno_nombre}}</strong></p>"},
    )
    assert respuesta.status_code == 200
    guardada = respuesta.json()
    assert guardada["asunto"] == "Hola {{alumno_nombre}}"
    assert guardada["cuerpo"] == "Hola {{alumno_nombre}}"
    assert "<strong>{{alumno_nombre}}</strong>" in guardada["cuerpo_html"]
    assert db.query(PlantillaEmail).filter_by(evento="APROBADA").one().cuerpo == guardada["cuerpo"]

    previa = await client.post(
        "/admin/plantillas/APROBADA/preview", headers=_headers(), json=guardada,
    )
    assert previa.status_code == 200
    assert previa.json() == {
        "asunto": "Hola Ana Pérez",
        "cuerpo": "Hola Ana Pérez",
        "cuerpo_html": "<p>Hola <strong>Ana Pérez</strong></p>",
    }
    assert previa.json() == construir_mensaje_completo(
        db, "APROBADA", "Ana Pérez", "FACE-2026-00001",
        {"observaciones": [], "rechazados": []},
    )
    assert construir_mensaje(db, "APROBADA", "Ana Pérez", "FACE-2026-00001",
                             {}) == ("Hola Ana Pérez", "Hola Ana Pérez")


@pytest.mark.asyncio
async def test_preview_es_admin_y_no_guarda_cambios(client, db):
    entrada = {"asunto": "Vista {{alumno_nombre}}", "cuerpo": "Texto",
               "cuerpo_html": "<p>Nuevo <em>{{alumno_nombre}}</em></p>"}
    assert (await client.post("/admin/plantillas/APROBADA/preview",
                              json=entrada)).status_code == 401
    assert (await client.post("/admin/plantillas/APROBADA/preview", json=entrada,
                              headers=_headers("auditor@face.unt.edu.ar", "auditor")
                              )).status_code == 403
    assert (await client.post("/admin/plantillas/OTRO/preview", json=entrada,
                              headers=_headers())).status_code == 404
    previa = await client.post("/admin/plantillas/APROBADA/preview",
                               json=entrada, headers=_headers())
    assert previa.status_code == 200
    assert previa.json()["cuerpo"] == "Nuevo Ana Pérez"
    assert db.query(PlantillaEmail).count() == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("entrada", [
    {"asunto": "Asunto", "cuerpo": "Texto",
     "cuerpo_html": '<p><a href="javascript:alert(1)">Click</a></p>'},
    {"asunto": "Asunto", "cuerpo": "Texto",
     "cuerpo_html": '<p><a href="data:text/html,alert(1)">Click</a></p>'},
    {"asunto": "Asunto", "cuerpo": "Texto",
     "cuerpo_html": '<p><a href="{{url_portal}}">Portal</a></p>'},
    {"asunto": "Asunto", "cuerpo": "Texto",
     "cuerpo_html": "<p>{{variable_inexistente}}</p>"},
    {"asunto": "Asunto", "cuerpo": "Texto", "cuerpo_html": ""},
    {"asunto": "Asunto", "cuerpo": "Texto", "cuerpo_html": "<p><br></p>"},
    {"asunto": "Asunto", "cuerpo": "Texto", "cuerpo_html": "<p>" + "X" * 5000 + "</p>"},
    {"asunto": "Asunto", "cuerpo": "Texto", "cuerpo_html": "<p>" + "X" * 4994 + "</p>"},
    {"asunto": "Asunto", "cuerpo": ""},
    {"asunto": "A" * 201, "cuerpo": "Texto"},
    {"asunto": "Asunto", "cuerpo": "X" * 5001},
    {"asunto": "Asunto {{variable_inexistente}}", "cuerpo": "Texto"},
])
async def test_put_y_preview_rechazan_entrada_invalida(client, db, entrada):
    for metodo, ruta in (("put", "/admin/plantillas/APROBADA"),
                         ("post", "/admin/plantillas/APROBADA/preview")):
        respuesta = await getattr(client, metodo)(ruta, json=entrada, headers=_headers())
        assert respuesta.status_code == 422, (metodo, respuesta.text)
    assert db.query(PlantillaEmail).count() == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("html", [
    "<p>{{alumno_<strong>nombre</strong>}}</p>",
    "<p>{{alumno_<em>nombre</em>}}</p>",
    "<p>{{alumno_<br>nombre}}</p>",
    '<p>{{alumno_<a href="https://face.unt.edu.ar">nombre</a>}}</p>',
    "<p>{{alumno_nombre</p>",
    "<p>Hola }} alumno</p>",
])
async def test_put_y_preview_rechazan_variables_html_partidas_o_incompletas(client, db, html):
    entrada = {"asunto": "Aviso", "cuerpo": "ignorar", "cuerpo_html": html}
    for metodo, ruta in (("put", "/admin/plantillas/APROBADA"),
                         ("post", "/admin/plantillas/APROBADA/preview")):
        respuesta = await getattr(client, metodo)(ruta, json=entrada, headers=_headers())
        assert respuesta.status_code == 422, (metodo, html, respuesta.text)
    assert db.query(PlantillaEmail).count() == 0


@pytest.mark.asyncio
async def test_html_con_formato_legitimo_y_variable_entera_genera_snapshot_y_mime(
    client, db, escenario, monkeypatch,
):
    _, sol = escenario
    entrada = {"asunto": "Aviso", "cuerpo": "ignorar",
               "cuerpo_html": "<p>Hola <em>{{alumno_nombre}}</em><br>Hasta luego</p>"}
    assert (await client.put("/admin/plantillas/APROBADA", json=entrada,
                             headers=_headers())).status_code == 200
    ids = publicar_evento(db, sol.id, "APROBADA", {})
    notificacion = db.get(Notificacion, ids[0])
    assert notificacion.cuerpo == "Hola Ana\nHasta luego"
    assert notificacion.cuerpo_html == "<p>Hola <em>Ana</em><br>Hasta luego</p>"
    assert "{{" not in notificacion.cuerpo_html

    mensajes = []

    class SMTP:
        def __init__(self, host, port, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def send_message(self, message):
            mensajes.append(message)

    monkeypatch.setattr(email_module.smtplib, "SMTP", SMTP)
    enviar_notificacion(notificacion.id,
                        email_module.EmailSender(Settings(smtp_ssl=False, smtp_tls=False)),
                        None, db)
    assert len(mensajes) == 1
    assert "<p>Hola <em>Ana</em><br>Hasta luego</p>" in (
        mensajes[0].get_body(preferencelist=("html",)).get_content())
    assert "{{" not in mensajes[0].get_body(preferencelist=("html",)).get_content()


def test_evento_no_guarda_snapshot_de_plantilla_html_antigua_con_variable_partida(db, escenario):
    _, sol = escenario
    db.add(PlantillaEmail(evento="APROBADA", asunto="Aviso",
                          cuerpo="Hola {{alumno_nombre}}",
                          cuerpo_html="<p>Hola {{alumno_<strong>nombre</strong>}}</p>",
                          updated_by="admin"))
    db.commit()
    with pytest.raises(ValueError, match="variable"):
        publicar_evento(db, sol.id, "APROBADA", {})
    assert db.query(Notificacion).count() == 0


@pytest.mark.asyncio
async def test_html_sanea_marcado_y_escapa_valores_sin_interpretarlos(client, db):
    entrada = {"asunto": "Hola", "cuerpo": "ignorar",
               "cuerpo_html": '<p onclick="alert(1)">{{alumno_nombre}}'
                              '<script>alert(1)</script><img src=x></p>'}
    previa = await client.post("/admin/plantillas/APROBADA/preview",
                               json=entrada, headers=_headers())
    assert previa.status_code == 200
    assert previa.json()["cuerpo_html"] == "<p>Ana Pérez</p>"
    assert previa.json()["cuerpo"] == "Ana Pérez"
    assert db.query(PlantillaEmail).count() == 0
    assert renderizar_mensaje(
        {"asunto": "Hola", "cuerpo": "{{alumno_nombre}}",
         "cuerpo_html": "<p>{{alumno_nombre}}</p>"},
        {"alumno_nombre": "<img src=x>"},
    ) == {"asunto": "Hola", "cuerpo": "<img src=x>",
          "cuerpo_html": "<p>&lt;img src=x&gt;</p>"}


@pytest.mark.asyncio
async def test_put_legacy_borra_html_anterior_y_preview_sigue_sin_html(client, db):
    db.add(PlantillaEmail(evento="APROBADA", asunto="Viejo", cuerpo="Anterior",
                         cuerpo_html="<p>Anterior</p>", updated_by="admin"))
    db.commit()
    entrada = {"asunto": "Nuevo", "cuerpo": "  Hola {{alumno_nombre}}  "}
    guardada = await client.put("/admin/plantillas/APROBADA",
                                json=entrada, headers=_headers())
    assert guardada.status_code == 200
    assert guardada.json()["cuerpo_html"] is None
    assert guardada.json()["cuerpo"] == "Hola {{alumno_nombre}}"
    assert db.query(PlantillaEmail).filter_by(evento="APROBADA").one().cuerpo_html is None
    previa = await client.post("/admin/plantillas/APROBADA/preview",
                               json=entrada, headers=_headers())
    assert previa.status_code == 200
    assert previa.json()["cuerpo_html"] is None
    assert previa.json()["cuerpo"] == "Hola Ana Pérez"


@pytest.mark.asyncio
async def test_html_hostil_se_sanea_desde_api_hasta_snapshot_y_mime(
    client, db, escenario, monkeypatch,
):
    _, sol = escenario
    entrada = {
        "asunto": "Aviso",
        "cuerpo": "no confiar en el texto enviado",
        "cuerpo_html": (
            '<p onclick="alert(1)">Hola <strong>{{alumno_nombre}}</strong>'
            '<script>alert("xss")</script>'
            '<img src="x" onerror="alert(1)">'
            '<a href="https://face.unt.edu.ar" onclick="alert(2)">Portal</a></p>'
        ),
    }
    previa = await client.post(
        "/admin/plantillas/APROBADA/preview", json=entrada, headers=_headers(),
    )
    assert previa.status_code == 200
    assert db.query(PlantillaEmail).count() == 0
    html_esperado = (
        '<p>Hola <strong>Ana</strong>'
        '<a href="https://face.unt.edu.ar" rel="noopener noreferrer">Portal</a></p>'
    )
    html_preview = previa.json()["cuerpo_html"]
    assert html_preview == html_esperado.replace("Ana", "Ana Pérez")
    assert '<script' not in html_preview
    assert '<img' not in html_preview
    assert 'onerror' not in html_preview
    assert 'onclick' not in html_preview

    respuesta = await client.put(
        "/admin/plantillas/APROBADA", json=entrada, headers=_headers(),
    )
    assert respuesta.status_code == 200
    fila = db.query(PlantillaEmail).filter_by(evento="APROBADA").one()
    assert fila.cuerpo_html == respuesta.json()["cuerpo_html"]
    assert fila.cuerpo == respuesta.json()["cuerpo"]
    assert "no confiar" not in fila.cuerpo
    assert "<script" not in fila.cuerpo_html
    assert "<img" not in fila.cuerpo_html
    assert "onclick" not in fila.cuerpo_html
    assert "onerror" not in fila.cuerpo_html

    ids = publicar_evento(db, sol.id, "APROBADA", {})
    notificacion = db.get(Notificacion, ids[0])
    assert notificacion.canal == "email"
    assert notificacion.cuerpo_html == html_esperado
    assert notificacion.cuerpo == previa.json()["cuerpo"].replace("Ana Pérez", "Ana")

    mensajes = []

    class SMTP:
        def __init__(self, host, port, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def send_message(self, message):
            mensajes.append(message)

    monkeypatch.setattr(email_module.smtplib, "SMTP", SMTP)
    sender = email_module.EmailSender(Settings(smtp_ssl=False, smtp_tls=False))
    enviar_notificacion(notificacion.id, sender, None, db)
    assert len(mensajes) == 1
    mime = mensajes[0]
    assert mime.get_body(preferencelist=("plain",)).get_content().strip() == notificacion.cuerpo
    html_mime = mime.get_body(preferencelist=("html",)).get_content()
    assert html_esperado in html_mime
    assert "Preinscripciones FACE UNT" in html_mime
    for atacante in ("<script", "<img src=\"x\"", "onerror", "onclick", "alert("):
        assert atacante not in html_mime

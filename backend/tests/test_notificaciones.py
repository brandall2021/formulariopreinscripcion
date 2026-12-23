from sqlalchemy.orm import Session
import app.main  # noqa: F401
from app.alumnos.models import Alumno
from app.catalogos.models import Carrera, Convocatoria
from app.notificaciones.events import publicar_evento
from app.consentimientos.models import Consentimiento
from app.notificaciones.models import Notificacion, PlantillaEmail
from app.notificaciones.service import enviar_notificacion
from app.notificaciones.service import drenar_notificaciones_pendientes
from app.notificaciones.plantillas import EVENTOS
from app.solicitudes.models import Solicitud
from app.solicitudes.service import registrar_transicion

class FakeSender:
    def __init__(self): self.enviados = []
    def send(self, to, subject, body): self.enviados.append((to, subject, body))

class FakeHtmlSender:
    def __init__(self): self.enviados = []
    def send(self, to, subject, body, body_html=None):
        self.enviados.append((to, subject, body, body_html))

class FakeWhatsApp:
    def __init__(self): self.enviados = []
    def send(self, to, body): self.enviados.append((to, body))

def test_publicacion_y_envio(db: Session):
    conv = Convocatoria(nombre="2026-not", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECONOT", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni="30123456",
                    email="ana-not@example.com", celular="+5493815555555")
    db.add_all([conv, car, alumno])
    db.flush()
    sol = Solicitud(numero="FACE-2026-90004", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni, estado="PENDIENTE_ALUMNO")
    db.add(sol)
    db.flush()
    db.add(Consentimiento(alumno_id=alumno.id, canal="whatsapp", aceptado=True))
    db.commit()
    encolados = []
    ids = publicar_evento(db, sol.id, "OBSERVADA",
                          {"observaciones": [{"documento_id": 7,
                                               "motivo": "DNI ilegible"}]},
                          on_enqueue=encolados.append)
    assert len(ids) == 2 and len(encolados) == 2
    assert {db.get(Notificacion, i).canal for i in ids} == {"email", "whatsapp"}
    email, wa = FakeSender(), FakeWhatsApp()
    for i in ids:
        enviar_notificacion(i, email, wa, db)
    assert len(email.enviados) == 1 and len(wa.enviados) == 1
    assert "DNI ilegible" in email.enviados[0][2]
    assert email.enviados[0][0] == alumno.email
    assert wa.enviados[0][0] == alumno.celular
    assert all(db.get(Notificacion, i).estado == "ENVIADA" for i in ids)

def test_idempotencia(db: Session):
    conv = Convocatoria(nombre="2026-idem", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo="ECOIDEM", activa=True)
    alumno = Alumno(apellido="Gómez", nombres="Ana", dni="34123456",
                    email="ana-idem@example.com", celular="+5493815555555")
    db.add_all([conv, car, alumno])
    db.flush()
    sol = Solicitud(numero="FACE-2026-90007", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=alumno.dni, estado="PENDIENTE_ALUMNO")
    db.add(sol)
    db.commit()
    datos = {"observaciones": [{"documento_id": 7, "motivo": "x"}]}
    ids1 = publicar_evento(db, sol.id, "OBSERVADA", datos)
    ids2 = publicar_evento(db, sol.id, "OBSERVADA", datos)
    assert ids1 == ids2


def _solicitud_notificable(db: Session, dni: str, email: str, nombre: str):
    conv = db.query(Convocatoria).filter_by(activa=True).first()
    if conv is None:
        conv = Convocatoria(nombre=f"2026-{nombre}", anio=2026, activa=True)
    car = Carrera(nombre="Economía", codigo=f"ECO{nombre}", activa=True)
    alumno = Alumno(apellido="Pérez", nombres="Ana", dni=dni, email=email,
                    celular="+5493815555555")
    db.add_all([conv, car, alumno])
    db.flush()
    sol = Solicitud(numero=f"FACE-2026-{nombre}", alumno_id=alumno.id,
                    convocatoria_id=conv.id, carrera_id=car.id,
                    tipo_ingresante="nuevo", dni=dni, estado="RECIBIDA")
    db.add(sol)
    db.commit()
    return sol


def test_idempotencia_no_reencola(db: Session):
    sol = _solicitud_notificable(db, "35123456", "noencola@example.com", "NOENCOLA")
    datos = {"observaciones": [{"documento_id": 7, "motivo": "x"}]}
    primera, segunda = [], []
    ids1 = publicar_evento(db, sol.id, "OBSERVADA", datos,
                           on_enqueue=primera.append)
    ids2 = publicar_evento(db, sol.id, "OBSERVADA", datos,
                           on_enqueue=segunda.append)
    assert ids1 == ids2 and len(primera) == 1 and segunda == []
    assert db.query(Notificacion).count() == 1


def test_clave_incluye_solicitud_y_version(db: Session):
    sol = _solicitud_notificable(db, "36123456", "clave1@example.com", "CLAVE1")
    otra = _solicitud_notificable(db, "37123456", "clave2@example.com", "CLAVE2")
    datos = {"observaciones": [{"documento_id": 7, "motivo": "mismo motivo"}]}
    id_a = publicar_evento(db, sol.id, "OBSERVADA", datos)
    id_b = publicar_evento(db, otra.id, "OBSERVADA", datos)
    assert id_a != id_b
    registrar_transicion(db, sol, "EN_VALIDACION", "worker")
    id_c = publicar_evento(db, sol.id, "OBSERVADA", datos)
    assert id_c != id_a
    assert db.query(Notificacion).count() == 3


def test_snapshots_preservan_html_y_whatsapp_plano(db: Session):
    sol = _solicitud_notificable(db, "39123456", "ana-snapshot@example.com", "SNAP")
    alumno = db.get(Alumno, sol.alumno_id)
    db.add(Consentimiento(alumno_id=alumno.id, canal="whatsapp", aceptado=True))
    plantilla = PlantillaEmail(
        evento="APROBADA", asunto="Aprobada",
        cuerpo="Hola {{alumno_nombre}}",
        cuerpo_html="<p>Hola <strong>{{alumno_nombre}}</strong></p>",
        updated_by="admin@face.unt.edu.ar",
    )
    db.add(plantilla)
    db.commit()

    encolados = []
    ids = publicar_evento(db, sol.id, "APROBADA", {}, on_enqueue=encolados.append)
    por_canal = {db.get(Notificacion, i).canal: db.get(Notificacion, i) for i in ids}
    assert set(por_canal) == {"email", "whatsapp"}
    assert por_canal["email"].cuerpo_html == "<p>Hola <strong>Ana</strong></p>"
    assert por_canal["email"].cuerpo == "Hola Ana"
    assert por_canal["whatsapp"].cuerpo_html is None
    assert por_canal["whatsapp"].cuerpo == "Hola Ana"
    assert publicar_evento(db, sol.id, "APROBADA", {}, on_enqueue=encolados.append) == ids
    assert len(encolados) == 2

    plantilla.cuerpo = "Texto actualizado"
    plantilla.cuerpo_html = "<p>Texto actualizado</p>"
    db.commit()
    db.expire_all()
    assert db.get(Notificacion, por_canal["email"].id).cuerpo_html == (
        "<p>Hola <strong>Ana</strong></p>"
    )
    assert db.get(Notificacion, por_canal["whatsapp"].id).cuerpo == "Hola Ana"

    # Cambiar solo el formato crea una nueva instantánea email, no otro WhatsApp.
    plantilla.cuerpo = "Hola {{alumno_nombre}}"
    plantilla.cuerpo_html = "<p>Hola <em>{{alumno_nombre}}</em></p>"
    db.commit()
    nuevos_ids = publicar_evento(db, sol.id, "APROBADA", {})
    nuevos = {db.get(Notificacion, i).canal: i for i in nuevos_ids}
    assert nuevos["email"] != por_canal["email"].id
    assert nuevos["whatsapp"] == por_canal["whatsapp"].id
    assert db.get(Notificacion, nuevos["email"]).cuerpo_html == "<p>Hola <em>Ana</em></p>"

    sender, whatsapp = FakeHtmlSender(), FakeWhatsApp()
    for notification_id in ids:
        enviar_notificacion(notification_id, sender, whatsapp, db)
    assert sender.enviados == [
        ("ana-snapshot@example.com", "Aprobada", "Hola Ana",
         "<p>Hola <strong>Ana</strong></p>")
    ]
    assert whatsapp.enviados == [(alumno.celular, "Hola Ana")]


def test_email_historico_sin_html_acepta_sender_de_tres_argumentos(db: Session):
    sol = _solicitud_notificable(db, "40123456", "viejo@example.com", "VIEJO")
    row = Notificacion(
        solicitud_id=sol.id, evento="APROBADA", canal="email",
        destinatario="viejo@example.com", estado="PENDIENTE",
        asunto="Anterior", cuerpo="Texto anterior", cuerpo_html=None,
        idempotency_key="email-historico-viejo",
    )
    db.add(row)
    db.commit()

    sender = FakeSender()
    enviar_notificacion(row.id, sender, FakeWhatsApp(), db)
    assert sender.enviados == [("viejo@example.com", "Anterior", "Texto anterior")]
    assert row.estado == "ENVIADA"


def test_eventos_operativos_crean_email_idempotente(db):
    sol = _solicitud_notificable(db, "41123456", "operativo@example.com", "OPERATIVO")
    eventos = (
        "SOLICITUD_CREADA", "DOCUMENTACION_RECIBIDA", "DOCUMENTO_OBSERVADO",
        "LISTA_CORRECCION", "DOCUMENTACION_APROBADA", "TRANSFERENCIA_BLOQUE",
        "SOLICITUD_RECHAZADA", "BLOQUE_SIN_CUPO",
    )

    for evento in eventos:
        ids = publicar_evento(db, sol.id, evento, {
            "bloque_anterior": "Mañana",
            "bloque_nuevo": "Tarde",
            "materias": ["Álgebra"],
            "horarios": ["Lunes 08:00-10:00"],
            "fecha": "23/12/2026",
            "motivo": "Reorganización administrativa",
        })
        assert len(ids) == 1
        assert db.get(Notificacion, ids[0]).evento == evento

    assert db.query(Notificacion).count() == len(eventos)


def test_transferencia_incluye_detalle_operativo_y_sanea_html(db):
    sol = _solicitud_notificable(db, "42123456", "transferencia@example.com", "TRANSFER")
    ids = publicar_evento(db, sol.id, "TRANSFERENCIA_BLOQUE", {
        "bloque_anterior": "Mañana <script>alert(1)</script>",
        "bloque_nuevo": "Tarde",
        "materias": ["Álgebra"],
        "horarios": ["Lunes 08:00-10:00"],
        "fecha": "23/12/2026",
        "motivo": "Cambio solicitado",
    })

    row = db.get(Notificacion, ids[0])
    assert "Mañana <script>" in row.cuerpo
    assert "Tarde" in row.cuerpo
    assert "Álgebra" in row.cuerpo
    assert "Lunes 08:00-10:00" in row.cuerpo
    assert "23/12/2026" in row.cuerpo
    assert "Cambio solicitado" in row.cuerpo


def test_enqueue_fallido_no_propaga_y_drain_reencola(db):
    sol = _solicitud_notificable(db, "43123456", "drain@example.com", "DRAIN")
    publicar_evento(db, sol.id, "SOLICITUD_CREADA", {}, on_enqueue=lambda _: (
        (_ for _ in ()).throw(RuntimeError("broker caído"))
    ))
    row = db.query(Notificacion).one()
    assert row.estado == "PENDIENTE"

    enqueued = []
    assert drenar_notificaciones_pendientes(db, enqueued.append) == 1
    assert enqueued == [row.id]


def test_eventos_no_declara_nombres_duplicados():
    assert len(EVENTOS) == len(set(EVENTOS))


def test_transferencia_html_escapa_variables_operativas(db):
    sol = _solicitud_notificable(db, "44123456", "html-transfer@example.com", "HTML")
    db.add(PlantillaEmail(
        evento="TRANSFERENCIA_BLOQUE",
        asunto="Cambio {{bloque_nuevo}}",
        cuerpo="Cambio {{bloque_nuevo}}",
        cuerpo_html="<p>{{bloque_nuevo}}</p><script>alert(1)</script>",
        updated_by="admin@example.com",
    ))
    db.commit()

    row = db.get(Notificacion, publicar_evento(
        db, sol.id, "TRANSFERENCIA_BLOQUE",
        {"bloque_nuevo": "<Tarde>", "bloque_anterior": "Mañana"},
    )[0])
    assert row.cuerpo_html == "<p>&lt;Tarde&gt;</p>"

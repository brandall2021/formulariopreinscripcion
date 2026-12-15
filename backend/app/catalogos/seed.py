from sqlalchemy.orm import Session
from app.auth.models import Usuario
from app.catalogos.models import Carrera, Convocatoria, RequisitoDocumental, TipoDocumento

TIPOS = [
    ("dni", "DNI", "Frente y dorso, color y legible"),
    ("foto_carnet", "Foto carnet", "Fondo claro, frente y perfil derecho"),
    ("acta_nacimiento", "Acta de nacimiento", "Actualizada, legalizada y de ambos lados"),
    ("titulo_secundario", "Título secundario", "Título o constancia sin materias adeudadas"),
    ("formulario_siu", "Formulario SIU Guaraní", "Formulario de preinscripción obtenido de SIU"),
    ("comprobante_pago", "Comprobante de pago", "Imagen o PDF legible"),
    ("formulario_inscripcion_jtp", "Formulario de Inscripción JTP completado",
     "Descargá el formulario, completalo y firmalo antes de subirlo."),
]
TIPOS_REQUISITO_SEMILLA = [tipo for tipo in TIPOS if tipo[0] != "formulario_inscripcion_jtp"]
CARRERAS = [("Contador Público", "CP"), ("Economía", "ECO"), ("Administración", "ADM")]

def seed_usuarios(db: Session) -> None:
    for email, rol in (
        ("auditor@face.unt.edu.ar", "auditor"),
        ("admin@face.unt.edu.ar", "admin"),
    ):
        if db.query(Usuario).filter_by(email=email).first() is None:
            db.add(Usuario(email=email, password_hash=None,
                           rol=rol, activo=True))
    db.commit()


def ensure_superadmin(db: Session, email: str) -> Usuario | None:
    email = email.strip().lower()
    if not email:
        return None
    usuario = db.query(Usuario).filter_by(email=email).first()
    if usuario is None:
        usuario = Usuario(
            email=email, password_hash=None, rol="superadmin", activo=True
        )
        db.add(usuario)
    else:
        usuario.rol = "superadmin"
        usuario.activo = True
    db.commit()
    return usuario


def seed_catalogos(db: Session) -> None:
    # El guard es específico de la convocatoria semilla: si ya existe otra
    # convocatoria (p. ej. de otro año), igual debemos cargar catálogos.
    if db.query(Convocatoria).filter_by(nombre="Convocatoria 2026").first() is not None:
        return
    conv = Convocatoria(nombre="Convocatoria 2026", anio=2026, activa=True)
    db.add(conv)
    db.flush()
    tipos = [TipoDocumento(codigo=c, nombre=n, descripcion=d) for c, n, d in TIPOS]
    carreras = [Carrera(nombre=n, codigo=c, activa=True) for n, c in CARRERAS]
    db.add_all(tipos + carreras)
    db.flush()
    db.add_all(RequisitoDocumental(
        convocatoria_id=conv.id, carrera_id=car.id,
        tipo_ingresante="nuevo", tipo_documento_id=td.id, obligatorio=True,
    ) for car in carreras for td in tipos
      if td.codigo != "formulario_inscripcion_jtp")
    db.commit()

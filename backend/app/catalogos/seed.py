from sqlalchemy.orm import Session
from app.auth.models import Usuario
from datetime import date, time
from app.catalogos.models import Carrera, Convocatoria, RequisitoDocumental, TipoDocumento
from app.catalogos.academic_models import Bloque, BloqueCupoIncremento, BloqueMateriaHorario, Materia

TIPOS = [
    ("dni", "DNI", "Frente y dorso, color y legible"),
    ("foto_carnet", "Foto carnet", "Fondo claro, frente y perfil derecho"),
    ("acta_nacimiento", "Acta de nacimiento", "Actualizada, legalizada y de ambos lados"),
    ("titulo_secundario", "Título secundario", "Título o constancia sin materias adeudadas"),
    ("formulario_siu", "Formulario SIU Guaraní", "Formulario de preinscripción obtenido de SIU"),
    ("comprobante_pago", "Comprobante de pago", "Imagen o PDF legible"),
]
CARRERAS = [("Contador Público", "CP"), ("Economía", "ECO"), ("Administración", "ADM")]


def ensure_requisitos_documentales(db: Session) -> None:
    """Ensure every career/convocatoria has the standard upload requirements."""
    tipos = db.query(TipoDocumento).all()
    carreras = db.query(Carrera).filter_by(activa=True).all()
    convocatorias = db.query(Convocatoria).all()
    for convocatoria in convocatorias:
        for carrera in carreras:
            for tipo in tipos:
                exists = db.query(RequisitoDocumental).filter_by(
                    convocatoria_id=convocatoria.id,
                    carrera_id=carrera.id,
                    tipo_ingresante="nuevo",
                    tipo_documento_id=tipo.id,
                ).first()
                if exists is None:
                    db.add(RequisitoDocumental(
                        convocatoria_id=convocatoria.id,
                        carrera_id=carrera.id,
                        tipo_ingresante="nuevo",
                        tipo_documento_id=tipo.id,
                        obligatorio=True,
                    ))
    db.commit()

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
    existente = db.query(Convocatoria).filter_by(nombre="Convocatoria 2026").first()
    if existente is not None:
        actor = db.query(Usuario).filter_by(email="seed.catalogos@face.unt.edu.ar").first()
        if actor is None:
            actor = Usuario(email="seed.catalogos@face.unt.edu.ar", password_hash=None,
                            rol="admin", activo=False)
            db.add(actor)
            db.flush()
        for bloque in db.query(Bloque).filter_by(convocatoria_id=existente.id).all():
            codigo = db.get(Carrera, bloque.carrera_id).codigo
            clave = f"seed-2026-{codigo}"
            if not db.query(BloqueCupoIncremento).filter_by(
                    bloque_id=bloque.id, idempotency_key=clave).first():
                db.add(BloqueCupoIncremento(
                    bloque_id=bloque.id, fecha=date(2026, 1, 15), cantidad=5,
                    actor_usuario_id=actor.id, idempotency_key=clave))
        if db.query(Convocatoria).filter_by(nombre="Convocatoria 2025").first() is None:
            db.add(Convocatoria(nombre="Convocatoria 2025", anio=2025, activa=False))
        db.commit()
        ensure_requisitos_documentales(db)
        return
    historica = Convocatoria(nombre="Convocatoria 2025", anio=2025, activa=False)
    conv = Convocatoria(nombre="Convocatoria 2026", anio=2026, activa=True)
    db.add(historica)
    db.add(conv)
    db.flush()
    tipos = [TipoDocumento(codigo=c, nombre=n, descripcion=d) for c, n, d in TIPOS]
    carreras = [Carrera(nombre=n, codigo=c, activa=True) for n, c in CARRERAS]
    db.add_all(tipos + carreras)
    db.flush()
    db.add_all(RequisitoDocumental(
        convocatoria_id=conv.id, carrera_id=car.id,
        tipo_ingresante="nuevo", tipo_documento_id=td.id, obligatorio=True,
    ) for car in carreras for td in tipos)
    actor = db.query(Usuario).filter_by(email="seed.catalogos@face.unt.edu.ar").first()
    if actor is None:
        actor = Usuario(email="seed.catalogos@face.unt.edu.ar", password_hash=None,
                        rol="admin", activo=False)
        db.add(actor)
        db.flush()
    materias = [Materia(nombre=nombre) for nombre in (
        "Matemática", "Introducción a la Economía", "Contabilidad",
    )]
    db.add_all(materias)
    db.flush()
    definiciones = (
        ("CP", "Turno mañana", 40, ((1, time(8), time(10)), (3, time(8), time(10)))),
        ("ECO", "Turno tarde", 35, ((2, time(14), time(16)), (4, time(14), time(16)))),
    )
    for codigo, nombre, cupo, horarios in definiciones:
        carrera = next(car for car in carreras if car.codigo == codigo)
        bloque = Bloque(convocatoria_id=conv.id, carrera_id=carrera.id,
                        nombre=nombre, cupo_inicial=cupo, activo=True)
        db.add(bloque)
        db.flush()
        for materia, (dia, inicio, fin) in zip(materias, horarios):
            db.add(BloqueMateriaHorario(bloque_id=bloque.id, materia_id=materia.id,
                                        dia_semana=dia, hora_inicio=inicio, hora_fin=fin))
        db.add(BloqueCupoIncremento(
            bloque_id=bloque.id, fecha=date(2026, 1, 15), cantidad=5,
            actor_usuario_id=actor.id, idempotency_key=f"seed-2026-{codigo}",
        ))
    db.commit()
    ensure_requisitos_documentales(db)

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from app.catalogos.models import Carrera, Convocatoria, RequisitoDocumental
from app.catalogos.academic_models import Bloque, BloqueCupoIncremento, BloqueMateriaHorario, Materia
from app.catalogos.router import router
from app.catalogos.seed import seed_catalogos, seed_usuarios
from app.infra.db import get_db

def test_seed_y_endpoints(db: Session):
    seed_usuarios(db)
    seed_catalogos(db)
    seed_catalogos(db)  # idempotente
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
    carreras = client.get("/catalogos/carreras").json()
    tipos = client.get("/catalogos/tipos-documentos").json()
    assert [c["nombre"] for c in carreras] == ["Contador Público", "Economía", "Administración"]
    assert {t["codigo"] for t in tipos} == {
        "dni", "foto_carnet", "acta_nacimiento", "titulo_secundario",
        "formulario_siu", "comprobante_pago",
    }
    conv = db.query(Convocatoria).filter_by(nombre="Convocatoria 2026").one()
    car = db.query(Carrera).filter_by(codigo="CP").one()
    requisitos = client.get("/catalogos/requisitos",
                            params={"convocatoria_id": conv.id, "carrera_id": car.id,
                                    "tipo_ingresante": "nuevo"}).json()
    assert len(requisitos) == 6


def test_seed_con_otra_convocatoria(db: Session):
    seed_usuarios(db)
    db.add(Convocatoria(nombre="Convocatoria 2025", anio=2025, activa=False))
    db.commit()
    seed_catalogos(db)
    assert db.query(Carrera).filter_by(codigo="CP").one() is not None
    assert db.query(Convocatoria).filter_by(nombre="Convocatoria 2026").one() is not None


def test_seed_crea_convocatorias_bloques_horarios_y_cupo_deterministas(db: Session):
    seed_catalogos(db)
    seed_catalogos(db)
    assert db.query(Convocatoria).count() == 2
    historica = db.query(Convocatoria).filter_by(nombre="Convocatoria 2025").one()
    activa = db.query(Convocatoria).filter_by(nombre="Convocatoria 2026").one()
    assert historica.activa is False
    bloques = db.query(Bloque).filter_by(convocatoria_id=activa.id).order_by(Bloque.nombre).all()
    assert len(bloques) >= 2
    assert all(b.cupo_inicial > 0 for b in bloques)
    assert all(db.query(BloqueMateriaHorario).filter_by(bloque_id=b.id).count() >= 2 for b in bloques)
    assert db.query(Materia).count() >= 3
    incrementos = db.query(BloqueCupoIncremento).all()
    assert len(incrementos) >= 1
    assert {item.idempotency_key for item in incrementos} == {"seed-2026-CP", "seed-2026-ECO"}
    assert len({item.actor_usuario_id for item in incrementos}) == 1


def test_seed_completa_requisitos_para_cualquier_convocatoria(db: Session):
    seed_catalogos(db)
    nueva = Convocatoria(nombre="Ingreso 2030", anio=2030, activa=False)
    db.add(nueva)
    db.commit()

    seed_catalogos(db)

    carrera = db.query(Carrera).filter_by(codigo="CP").one()
    requisitos = db.query(RequisitoDocumental).filter_by(
        convocatoria_id=nueva.id,
        carrera_id=carrera.id,
        tipo_ingresante="nuevo",
    ).all()
    assert len(requisitos) == 6

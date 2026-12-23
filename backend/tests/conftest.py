import pytest
from sqlalchemy import create_engine
from sqlalchemy import inspect, text
from sqlalchemy.orm import sessionmaker
from app.infra.config import get_settings
from app.infra.db import Base
# Register academic tables before create_all; these models are otherwise
# imported only by tests that exercise the academic catalog.
from app.catalogos import academic_models  # noqa: F401
from app.auth import models as auth_models  # noqa: F401
from app.admin_ops import models as admin_ops_models  # noqa: F401

@pytest.fixture(scope="session")
def test_engine():
    engine = create_engine(get_settings().test_database_url)
    Base.metadata.create_all(engine)
    yield engine
    Base.metadata.drop_all(engine)
    engine.dispose()

@pytest.fixture
def db(test_engine):
    # Los tests hacen commit, así que limpiamos filas entre casos para que
    # las aserciones de conteo y los `.one()` no vean datos de otros módulos.
    # Migration tests intentionally downgrade the schema; restore the
    # metadata tables before the next isolated test without touching an
    # external database or discarding unrelated data.
    Base.metadata.create_all(test_engine)
    columns = {column["name"] for column in inspect(test_engine).get_columns("solicitudes")}
    if "bloque_id" not in columns:
        with test_engine.begin() as conn:
            conn.execute(text(
                "ALTER TABLE solicitudes ADD COLUMN bloque_id INTEGER REFERENCES bloques(id)"
            ))
    with test_engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())
    testing_session = sessionmaker(bind=test_engine, expire_on_commit=False)
    with testing_session() as session:
        yield session
        session.rollback()

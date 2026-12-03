import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db, make_engine
from app.main import app


@pytest.fixture
def db():
    # StaticPool keeps one connection, so the in-memory database survives.
    engine = make_engine("sqlite://", poolclass=StaticPool)
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


@pytest.fixture
def client(db):
    app.dependency_overrides[get_db] = lambda: db
    # Without a "with" block the startup code does not run, so app.db is untouched.
    yield TestClient(app)
    app.dependency_overrides.clear()

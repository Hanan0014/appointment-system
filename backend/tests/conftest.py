import bcrypt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app import limits
from app.ai.providers import get_provider, get_transcriber
from app.db import Base, get_db, make_engine
from app.main import app
from app.models import User
from app.security import create_token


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
    # A developer's real .env may hold API keys. Tests must never use them.
    app.dependency_overrides[get_provider] = lambda: None
    app.dependency_overrides[get_transcriber] = lambda: None
    limits.clear_all()  # counts from one test must not limit the next
    # Without a "with" block the startup code does not run, so app.db is untouched.
    yield TestClient(app)
    app.dependency_overrides.clear()

# 4 rounds is bcrypt's minimum. The real setting is slow on purpose.
FAST_HASH = bcrypt.hashpw(b"demo1234", bcrypt.gensalt(4)).decode()


@pytest.fixture
def user(db):
    user = User(
        email="reception@clinic.test",
        password_hash=FAST_HASH,
        name="Reception",
    )
    db.add(user)
    db.commit()
    return user


@pytest.fixture
def auth_client(client, user):
    client.headers["Authorization"] = f"Bearer {create_token(user.id)}"
    return client

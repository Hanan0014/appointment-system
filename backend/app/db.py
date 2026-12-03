from collections.abc import Iterator

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import normalize_db_url, settings


class Base(DeclarativeBase):
    pass


def _enable_foreign_keys(connection, _record) -> None:
    # SQLite ignores foreign keys unless each connection turns them on.
    connection.execute("PRAGMA foreign_keys=ON")


def make_engine(url: str, **options) -> Engine:
    url = normalize_db_url(url)
    if url.startswith("sqlite"):
        # FastAPI may use a session from a different thread than the one that made it.
        engine = create_engine(url, connect_args={"check_same_thread": False}, **options)
        event.listen(engine, "connect", _enable_foreign_keys)
        return engine
    # Hosted Postgres closes idle connections, so test each one before using it.
    return create_engine(url, pool_pre_ping=True, **options)


engine = make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine)


def get_db() -> Iterator[Session]:
    """Give each request its own session and always close it."""
    with SessionLocal() as session:
        yield session

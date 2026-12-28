"""
Database engine and session management using SQLAlchemy 2.0.
Works with SQLite locally and PostgreSQL in production via DATABASE_URL.
"""

from __future__ import annotations

from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool

from config import Config


class Base(DeclarativeBase):
    """Declarative base for all ORM models."""


def _normalize_database_url(url: str) -> str:
    """Ensure SQLAlchemy 2.1+ uses psycopg2 for Render/Railway/Docker postgres URLs."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg2://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg2://" + url[len("postgresql://") :]
    return url


def _make_engine(database_url: str):
    database_url = _normalize_database_url(database_url)
    kwargs: dict[str, Any] = {"future": True, "pool_pre_ping": True}
    if database_url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
        if database_url.endswith(":memory:"):
            kwargs["poolclass"] = StaticPool
        else:
            db_path = database_url.replace("sqlite:///", "", 1)
            Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    else:
        kwargs["pool_size"] = 5
        kwargs["max_overflow"] = 10

    eng = create_engine(database_url, **kwargs)
    if database_url.startswith("sqlite"):

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragma(dbapi_conn, _conn_record) -> None:
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.close()

    return eng


_engine = None
_SessionLocal = None


def init_db(database_url: str | None = None) -> None:
    """Initialize SQLAlchemy engine, create tables, and seed reference data."""
    global _engine, _SessionLocal
    url = database_url or Config.DATABASE_URL
    if _engine is not None:
        _engine.dispose()
    _engine = _make_engine(url)
    _SessionLocal = sessionmaker(bind=_engine, autoflush=False, autocommit=False, expire_on_commit=False)

    # Import models so metadata is populated
    from app_pkg import models  # noqa: F401

    if _engine.dialect.name == "postgresql":
        # Serialize schema bootstrap across concurrent Gunicorn workers / deploys.
        with _engine.connect() as conn:
            conn.execute(text("SELECT pg_advisory_lock(7249101)"))
            try:
                Base.metadata.create_all(bind=conn)
                conn.commit()
            finally:
                conn.execute(text("SELECT pg_advisory_unlock(7249101)"))
                conn.commit()
    else:
        Base.metadata.create_all(bind=_engine)


def get_session() -> Session:
    if _SessionLocal is None:
        init_db()
    return _SessionLocal()


@contextmanager
def db_session() -> Generator[Session, None, None]:
    session = get_session()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


def get_engine():
    if _engine is None:
        init_db()
    return _engine

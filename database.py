"""Database engine and session management for Twiggy Genie.

Supports SQLite for local testing and PostgreSQL via DATABASE_URL for deployment
(for example on Render).
"""

from __future__ import annotations

import logging
import os
import time
from collections.abc import Generator

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

load_dotenv()

DEFAULT_SQLITE_URL = "sqlite:///./twiggy_genie.db"


def normalize_database_url(raw_url: str | None) -> str:
    """Normalize provider URLs so SQLAlchemy 2 + psycopg v3 work smoothly."""
    url = (raw_url or "").strip() or DEFAULT_SQLITE_URL
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg://", 1)
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


DATABASE_URL = normalize_database_url(os.getenv("DATABASE_URL"))

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
    future=True,
)

SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    class_=Session,
)


class Base(DeclarativeBase):
    """Shared declarative base class for all SQLAlchemy ORM models."""


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a scoped database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def wait_for_db(max_attempts: int = 10, delay_seconds: float = 2.0) -> None:
    """Wait for the database (e.g. cold-starting Render PostgreSQL) to accept connections."""
    logger = logging.getLogger(__name__)
    last_error: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return
        except Exception as exc:
            last_error = exc
            if attempt < max_attempts:
                logger.warning(
                    "Database not ready (attempt %s/%s): %s. Retrying in %ss...",
                    attempt,
                    max_attempts,
                    type(exc).__name__,
                    delay_seconds,
                )
                time.sleep(delay_seconds)
    if last_error is not None:
        raise last_error


def init_db() -> None:
    """Create database tables if they do not already exist."""
    # Ensure ORM models are imported so SQLAlchemy metadata is populated.
    import models  # noqa: F401

    Base.metadata.create_all(bind=engine)

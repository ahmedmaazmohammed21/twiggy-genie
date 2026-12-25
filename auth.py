"""Authentication helpers: Argon2 password hashing, JWT creation, and Bearer verification."""

from __future__ import annotations

import logging
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlalchemy.orm import Session

from database import get_db
from models import User

load_dotenv()

logger = logging.getLogger(__name__)

# Use Argon2 via pwdlib for any password-authenticated accounts (never plain text).
password_hasher = PasswordHash.recommended()

JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "120"))

_configured_secret = (os.getenv("JWT_SECRET_KEY") or "").strip()
if _configured_secret and _configured_secret != "replace-with-a-long-random-secret":
    JWT_SECRET_KEY = _configured_secret
else:
    # Safe in-memory random fallback for local development/testing only.
    # Set JWT_SECRET_KEY in Render environment variables so tokens stay valid across restarts.
    JWT_SECRET_KEY = secrets.token_urlsafe(32)
    logger.warning(
        "JWT_SECRET_KEY is not configured; using a temporary in-memory key for this process."
    )

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(plain_password: str) -> str:
    """Hash a plain-text password with Argon2 before storing in the database."""
    return password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plain-text password against a stored Argon2 hash."""
    return password_hasher.verify(plain_password, password_hash)


def create_access_token(
    user_id: str,
    *,
    is_eval_user: bool = False,
    expires_minutes: int | None = None,
) -> str:
    """Create a signed JWT Bearer token scoped to a single user ID."""
    now = datetime.now(timezone.utc)
    lifetime = expires_minutes if expires_minutes is not None else JWT_EXPIRE_MINUTES
    expire_at = now + timedelta(minutes=lifetime)

    payload = {
        "sub": user_id,
        "jti": str(uuid.uuid4()),
        "type": "access",
        "is_eval": is_eval_user,
        "iat": int(now.timestamp()),
        "exp": int(expire_at.timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and validate a signed JWT, raising 401 on any invalid or expired token."""
    try:
        payload = jwt.decode(
            token,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "exp", "iat"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token has expired.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    if payload.get("type") != "access" or not isinstance(payload.get("sub"), str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return payload


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """FastAPI dependency enforcing Bearer JWT authentication and user lookup."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    payload = decode_access_token(credentials.credentials)
    user_id = payload["sub"]

    user = db.query(User).filter(User.id == user_id, User.is_active.is_(True)).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authenticated user was not found.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user

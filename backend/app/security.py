from datetime import UTC, datetime, timedelta

import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import User

ALGORITHM = "HS256"
TOKEN_LIFETIME = timedelta(hours=8)
MAX_PASSWORD_BYTES = 72  # bcrypt cannot use more than this

# auto_error=False lets us return our own 401 when the header is missing.
bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode(), password_hash.encode())


def create_token(user_id: int) -> str:
    claims = {"sub": str(user_id), "exp": datetime.now(UTC) + TOKEN_LIFETIME}
    return jwt.encode(claims, settings.jwt_secret, ALGORITHM)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> User:
    """Return the logged-in user, or stop the request with 401."""
    user = _user_from_token(db, credentials.credentials) if credentials else None
    if user is None:
        raise HTTPException(
            401, "Please log in again.", headers={"WWW-Authenticate": "Bearer"}
        )
    return user


def _user_from_token(db: Session, token: str) -> User | None:
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[ALGORITHM],  # never trust the algorithm named in the token
            options={"require": ["sub", "exp"]},
        )
        return db.get(User, int(claims["sub"]))
    except (jwt.InvalidTokenError, ValueError):
        return None

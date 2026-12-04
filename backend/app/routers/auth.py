import math

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.limits import LOGIN_FAILURES, too_many
from app.models import User
from app.security import (
    MAX_PASSWORD_BYTES,
    create_token,
    get_current_user,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])

# Checked when the email is unknown, so both failures take a similar time.
UNKNOWN_USER_HASH = hash_password("no user has this password")


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1)

    @field_validator("email", "password")
    @classmethod
    def no_null_characters(cls, value: str) -> str:
        if "\x00" in value:  # Postgres cannot store them
            raise ValueError("Null characters are not allowed")
        return value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, value: str) -> str:
        if len(value.encode()) > MAX_PASSWORD_BYTES:
            raise ValueError("Password is too long")
        return value


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    name: str


class CurrentUser(BaseModel):
    email: str
    name: str


@router.post("/login")
def login(body: LoginRequest, request: Request, db: Session = Depends(get_db)) -> LoginResponse:
    # Counted per email and address, so one person guessing cannot lock out everyone.
    address = request.client.host if request.client else "unknown"
    key = f"{body.email}|{address}"
    if wait := LOGIN_FAILURES.wait_seconds(key):
        minutes = math.ceil(wait / 60)
        message = f"Too many failed sign-in attempts. Try again in {minutes} minutes."
        raise too_many(message, wait)

    user = db.scalar(select(User).where(User.email == body.email))
    password_hash = user.password_hash if user else UNKNOWN_USER_HASH
    password_ok = verify_password(body.password, password_hash)
    if user is None or not password_ok:
        LOGIN_FAILURES.record(key)
        raise HTTPException(401, "Wrong email or password.")
    return LoginResponse(access_token=create_token(user.id), name=user.name)


@router.get("/me")
def me(user: User = Depends(get_current_user)) -> CurrentUser:
    return CurrentUser(email=user.email, name=user.name)

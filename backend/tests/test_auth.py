from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.config import settings
from app.security import create_token, hash_password, verify_password

EMAIL = "reception@clinic.test"
PASSWORD = "demo1234"


def login(client, email=EMAIL, password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def me(client, token):
    return client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})


def signed(claims, secret=settings.jwt_secret, algorithm="HS256"):
    return jwt.encode(claims, secret, algorithm)


def in_one_hour():
    return datetime.now(UTC) + timedelta(hours=1)


# Passwords


def test_password_is_hashed_and_verified():
    hashed = hash_password(PASSWORD)

    assert PASSWORD not in hashed
    assert hashed != hash_password(PASSWORD)  # each hash has its own salt
    assert verify_password(PASSWORD, hashed)
    assert not verify_password("wrong", hashed)


# Login


def test_login_ok(client, user):
    response = login(client)

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["name"] == "Reception"
    assert me(client, body["access_token"]).json() == {"email": EMAIL, "name": "Reception"}


@pytest.mark.parametrize("email", ["Reception@Clinic.Test", f"  {EMAIL} "])
def test_login_email_ignores_case_and_spaces(client, user, email):
    assert login(client, email=email).status_code == 200


def test_wrong_password_and_unknown_email_look_the_same(client, user):
    wrong_password = login(client, password="wrong")
    unknown_email = login(client, email="nobody@clinic.test")

    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()


def test_unknown_email_still_checks_a_password(client, user, monkeypatch):
    # Skipping the slow check would let response time reveal which emails exist.
    checked = []
    monkeypatch.setattr(
        "app.routers.auth.verify_password", lambda *args: checked.append(args) or False
    )

    login(client, email="nobody@clinic.test")

    assert len(checked) == 1


@pytest.mark.parametrize(
    "email, password",
    [
        (EMAIL, ""),
        (EMAIL, "a" * 73),
        (EMAIL, "é" * 37),  # 37 characters but 74 bytes
        (EMAIL, "a\x00b"),
        ("a\x00b", PASSWORD),
        ("", PASSWORD),
    ],
)
def test_invalid_input_is_422(client, user, email, password):
    assert login(client, email=email, password=password).status_code == 422


def test_password_of_exactly_72_bytes_is_accepted(client, user):
    assert login(client, password="a" * 72).status_code == 401


# Tokens


def test_token_expires_after_8_hours(user):
    before = datetime.now(UTC)

    claims = jwt.decode(create_token(user.id), settings.jwt_secret, algorithms=["HS256"])

    lifetime = datetime.fromtimestamp(claims["exp"], UTC) - before
    assert timedelta(hours=7, minutes=59) < lifetime <= timedelta(hours=8, seconds=1)
    assert claims["sub"] == str(user.id)
    assert PASSWORD not in str(claims)


def test_missing_token_is_401(client):
    response = client.get("/auth/me")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    "make_token",
    [
        lambda: "not-a-token",
        lambda: signed({"sub": "1", "exp": datetime.now(UTC) - timedelta(seconds=1)}),
        lambda: signed({"sub": "1", "exp": in_one_hour()}, secret="x" * 32),
        lambda: signed({"sub": "1", "exp": in_one_hour()}, secret=None, algorithm="none"),
        lambda: signed({"sub": "1"}),
        lambda: signed({"exp": in_one_hour()}),
        lambda: signed({"sub": "abc", "exp": in_one_hour()}),
        lambda: signed({"sub": "999", "exp": in_one_hour()}),
    ],
    ids=[
        "garbage", "expired", "wrong secret", "unsigned", "no expiry", "no user",
        "bad user", "unknown user",
    ],
)
def test_bad_token_is_401(client, user, make_token):
    assert me(client, make_token()).status_code == 401


def test_deleted_user_is_401(client, db, user):
    token = create_token(user.id)
    db.delete(user)
    db.commit()

    assert me(client, token).status_code == 401


def test_auth_client_is_logged_in(auth_client):
    assert auth_client.get("/auth/me").status_code == 200


# Validation errors


def test_malformed_unicode_is_422(client):
    response = client.post(
        "/auth/login",
        content=b'{"email": "a\\ud800", "password": "\\ud800"}',
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422


def test_validation_error_does_not_echo_the_password(client):
    response = login(client, password="secret" * 20)

    assert response.status_code == 422
    assert "secret" not in response.text
    assert response.json()["detail"][0]["loc"] == ["body", "password"]
    assert "too long" in response.json()["detail"][0]["msg"]

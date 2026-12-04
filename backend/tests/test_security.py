from datetime import datetime

import pytest

from app import limits
from app.clock import get_now
from app.main import app

LOGIN = {"email": "reception@clinic.test", "password": "demo1234"}


@pytest.fixture(autouse=True)
def fresh_limits():
    limits.clear_all()
    yield
    limits.clear_all()


def login(client, password="demo1234", email=LOGIN["email"]):
    return client.post("/auth/login", json={"email": email, "password": password})


# Login limit


def test_five_wrong_passwords_lock_that_email(client, user):
    for _ in range(5):
        assert login(client, "wrong").status_code == 401

    response = login(client)  # even the right password is refused for now

    assert response.status_code == 429
    assert response.json() == {
        "detail": "Too many failed sign-in attempts. Try again in 15 minutes."
    }
    assert response.headers["retry-after"] == "900"


def test_successful_logins_are_not_counted(client, user):
    for _ in range(10):
        assert login(client).status_code == 200


def test_a_lock_on_one_email_does_not_block_another(client, user):
    for _ in range(5):
        login(client, "wrong")

    assert login(client, email="other@clinic.test").status_code == 401


def test_email_case_cannot_be_used_to_get_more_tries(client, user):
    for n in range(5):
        login(client, "wrong", email=LOGIN["email"].upper() if n % 2 else LOGIN["email"])

    assert login(client).status_code == 429


# Assistant limits


class FakeAI:
    def extract(self, text, today, doctors):
        return "not json"


@pytest.fixture
def ai(auth_client):
    from app.ai.providers import get_provider

    app.dependency_overrides[get_provider] = FakeAI
    app.dependency_overrides[get_now] = lambda: datetime(2026, 12, 1)
    return auth_client


def parse(client):
    return client.post("/assistant/parse", json={"text": "x"})


def test_ten_requests_a_minute_per_user(ai):
    for _ in range(10):
        assert parse(ai).status_code == 200

    response = parse(ai)

    assert response.status_code == 429
    assert response.json()["detail"].startswith("Please wait")
    assert 1 <= int(response.headers["retry-after"]) <= 60


def test_daily_limit_for_the_whole_site(ai, monkeypatch):
    monkeypatch.setattr(limits.ASSISTANT_DAILY, "limit", 3)
    for _ in range(3):
        parse(ai)

    response = parse(ai)

    assert response.status_code == 429
    assert response.json()["detail"] == (
        "The assistant has reached today's limit. Please book with the form."
    )


# Headers


def test_security_headers(client):
    headers = client.get("/health").headers

    assert headers["x-content-type-options"] == "nosniff"
    assert headers["x-frame-options"] == "DENY"
    assert headers["referrer-policy"] == "no-referrer"
    assert headers["cache-control"] == "no-store"

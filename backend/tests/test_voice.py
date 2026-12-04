from datetime import datetime

import pytest

from app.ai.intent import ProviderError
from app.ai.providers import get_provider, get_transcriber
from app.clock import get_now
from app.main import app
from app.models import Doctor


class FakeAI:
    def extract(self, text, today, doctors):
        return "not json"


class FakeVoice:
    def transcribe(self, audio, content_type, hint):
        return " Dr Perera on Monday "


@pytest.fixture
def ai(auth_client):
    app.dependency_overrides[get_provider] = FakeAI
    app.dependency_overrides[get_transcriber] = FakeVoice
    app.dependency_overrides[get_now] = lambda: datetime(2026, 12, 1)
    return auth_client


def parse(client):
    return client.post("/assistant/parse", json={"text": "x"})


def speak(client, data=b"fake audio", content_type="audio/webm;codecs=opus"):
    files = {"audio": ("speech.webm", data, content_type)}
    return client.post("/assistant/transcribe", files=files)


def test_voice_returns_the_text(ai):
    response = speak(ai)

    assert response.status_code == 200
    assert response.json() == {"text": "Dr Perera on Monday"}


def test_voice_hint_lists_active_doctors_only(ai, db):
    db.add_all([Doctor(name="Dr Perera", specialty="GP"), Doctor(name="Dr Old", specialty="GP", active=False)])
    db.commit()
    heard = []

    class Listener:
        def transcribe(self, audio, content_type, hint):
            heard.append((audio, content_type, hint))
            return "ok"

    app.dependency_overrides[get_transcriber] = Listener
    speak(ai)

    assert heard == [(b"fake audio", "audio/webm", "Doctors: Dr Perera.")]


@pytest.mark.parametrize(
    "data, content_type",
    [(b"", "audio/webm"), (b"x", "text/plain"), (b"x" * 2_000_001, "audio/webm")],
    ids=["empty", "not audio", "too large"],
)
def test_bad_audio_is_refused(ai, data, content_type):
    response = speak(ai, data, content_type)

    assert response.status_code == 422
    assert response.json()["detail"] in (
        "No audio was received.",
        "Please send an audio recording.",
        "The recording is too long. Please keep it under 30 seconds.",
    )


def test_voice_failure_is_explained(ai):
    class Broken:
        def transcribe(self, *args):
            raise ProviderError("down")

    app.dependency_overrides[get_transcriber] = Broken

    response = speak(ai)

    assert response.status_code == 503
    assert response.json() == {"detail": "Voice input is unavailable. Please type the request."}


def test_voice_without_a_key(ai):
    app.dependency_overrides[get_transcriber] = lambda: None

    assert speak(ai).status_code == 503
    assert ai.get("/assistant/status").json() == {"enabled": True, "voice": False}


def test_voice_needs_login(client):
    assert speak(client).status_code == 401


def test_voice_counts_towards_the_same_limits(ai):
    for _ in range(10):
        assert speak(ai).status_code == 200

    assert parse(ai).status_code == 429

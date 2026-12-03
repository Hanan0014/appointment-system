"""Uses a small local web server in place of Groq and Gemini, so no key or network is needed."""

import json
import time
from datetime import date
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread

import pytest

from app.ai.intent import ProviderError
from app.ai.providers import OpenAICompatibleProvider, build_prompt, make_provider
from app.config import Settings

DOCTORS = [{"id": 1, "name": "Dr Perera", "specialty": "Cardiology"}]
TODAY = date(2026, 12, 3)


class FakeLLM:
    def __init__(self):
        self.status = 200
        self.body = completion('{"ok": true}')
        self.delay = 0
        self.requests = []


def completion(content, **message):
    return {
        "id": "1", "object": "chat.completion", "created": 1, "model": "m",
        "choices": [
            {
                "index": 0, "finish_reason": "stop",
                "message": {"role": "assistant", "content": content, **message},
            }
        ],
    }


@pytest.fixture
def llm():
    fake = FakeLLM()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            size = int(self.headers["Content-Length"])
            headers = {name.lower(): value for name, value in self.headers.items()}
            fake.requests.append((self.path, headers, json.loads(self.rfile.read(size))))
            time.sleep(fake.delay)
            data = fake.body if isinstance(fake.body, bytes) else json.dumps(fake.body).encode()
            try:
                self.send_response(fake.status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            except OSError:
                pass  # the client gave up, which the timeout test wants

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    Thread(target=server.serve_forever, daemon=True).start()
    fake.url = f"http://127.0.0.1:{server.server_port}/v1"
    yield fake
    server.shutdown()
    server.server_close()


def ask(llm, text="Dr Perera tomorrow", **options):
    provider = OpenAICompatibleProvider(llm.url, "secret-key", "some-model", **options)
    return provider.extract(text, TODAY, DOCTORS)


def test_returns_the_reply(llm):
    assert ask(llm) == '{"ok": true}'


def test_request_contains_what_the_model_needs(llm):
    ask(llm, "Dr Perera tomorrow")

    path, headers, body = llm.requests[0]
    assert path == "/v1/chat/completions"
    assert headers["authorization"] == "Bearer secret-key"
    assert body["model"] == "some-model"
    assert body["messages"][0] == {"role": "system", "content": build_prompt(TODAY, DOCTORS)}
    assert body["messages"][1] == {"role": "user", "content": "Dr Perera tomorrow"}


def test_request_asks_for_a_strict_schema(llm):
    ask(llm)

    wanted = llm.requests[0][2]["response_format"]["json_schema"]
    assert wanted["strict"] is True
    assert wanted["schema"]["additionalProperties"] is False
    assert set(wanted["schema"]["required"]) == set(wanted["schema"]["properties"])


def test_prompt_lists_doctors_and_dates():
    prompt = build_prompt(TODAY, DOCTORS)

    assert "Today is Thursday 2026-12-03" in prompt
    assert "Friday 2026-12-04" in prompt
    assert "Sunday 2026-12-06 (this week)" in prompt
    assert "Monday 2026-12-07 (next week)" in prompt
    assert "Sunday 2026-12-13 (next week)" in prompt
    assert "Monday 2026-12-14\n" in prompt
    assert '"name": "Dr Perera"' in prompt


@pytest.mark.parametrize("status", [400, 401, 429, 500])
def test_http_errors_become_provider_errors(llm, status):
    llm.status = status
    llm.body = {"error": {"message": "bad key secret-key"}}

    with pytest.raises(ProviderError) as error:
        ask(llm)

    assert "secret-key" not in str(error.value)
    assert len(llm.requests) == 1  # no slow hidden retries


@pytest.mark.parametrize(
    "body",
    [completion(None), completion(""), {**completion("x"), "choices": []}, b"<html>", {}],
    ids=["no content", "empty", "no choices", "not json", "wrong shape"],
)
def test_unusable_replies_become_provider_errors(llm, body):
    llm.body = body

    with pytest.raises(ProviderError):
        ask(llm)


def test_slow_reply_times_out(llm):
    llm.delay = 1

    started = time.monotonic()
    with pytest.raises(ProviderError):
        ask(llm, timeout=0.2)
    assert time.monotonic() - started < 0.9


def test_unreachable_server():
    with pytest.raises(ProviderError):
        OpenAICompatibleProvider("http://127.0.0.1:9/v1", "k", "m").extract("x", TODAY, DOCTORS)


# Choosing a provider


def settings(**values):
    defaults = {"groq_api_key": "", "gemini_api_key": "", "llm_provider": "groq", "llm_model": ""}
    return Settings(_env_file=None, **{**defaults, **values})


def test_no_key_means_no_provider():
    assert make_provider(settings()) is None


@pytest.mark.parametrize(
    "name, host, model",
    [
        ("groq", "api.groq.com", "openai/gpt-oss-120b"),
        ("gemini", "generativelanguage.googleapis.com", "gemini-3.5-flash-lite"),
    ],
)
def test_provider_is_chosen_by_settings(name, host, model):
    provider = make_provider(settings(llm_provider=name, **{f"{name}_api_key": "k"}))

    assert host in provider.base_url
    assert provider.model == model


def test_a_key_for_the_other_provider_is_not_used():
    assert make_provider(settings(llm_provider="groq", gemini_api_key="k")) is None


def test_model_can_be_changed():
    assert make_provider(settings(groq_api_key="k", llm_model="other")).model == "other"


def test_keys_are_hidden_when_settings_are_printed():
    assert "sk-private" not in repr(settings(groq_api_key="sk-private"))

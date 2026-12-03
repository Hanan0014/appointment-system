"""Compare language models on the same requests, using the real APIs and your keys.

python -m evals.run_evals --split dev --runs 1 groq:openai/gpt-oss-120b gemini:gemini-3.5-flash-lite

Each reply is scored after the app's own checks, because that is what the receptionist sees.
"""

import argparse
import json
import math
import statistics
import time
from datetime import date
from pathlib import Path

from openai import OpenAIError, RateLimitError
from pydantic import ValidationError

from app.ai.assistant import clean_intent
from app.ai.intent import BookingIntent
from app.ai.providers import PROVIDERS, OpenAICompatibleProvider
from app.config import settings
from app.models import Doctor

_DATA = json.loads(Path(__file__).with_name("assistant_cases.json").read_text())
DOCTORS = _DATA["doctors"]
CASES = _DATA["cases"]

FIELDS = ("doctors", "date_from", "date_to", "part_of_day", "duration_min", "patient_query")
NOTHING = ([], None, "any")
RATE_LIMIT_WAITS = 6

# USD per million input and output tokens, from the providers' pages on 2026-12-03.
PRICES = {
    "openai/gpt-oss-120b": (0.33, 0.71),
    "openai/gpt-oss-20b": (0.17, 0.36),
    "gemini-3.8-flash": (0.75, 3.75),
    "gemini-3.5-flash-lite": (0.30, 2.50),
}


def understood(reply: str, today: date) -> dict | None:
    """Return what the app would use from this reply, or None if it is unusable."""
    try:
        intent = BookingIntent.model_validate_json(reply)
    except ValidationError:
        return None
    doctors = clean_intent(intent, [Doctor(**d, active=True) for d in DOCTORS], today)
    values = intent.model_dump(mode="json")
    return {
        "doctors": [doctor.id for doctor in doctors],
        **{field: values[field] for field in FIELDS[1:]},
        "part_of_day": values["part_of_day"] or "any",
    }


def _same(field: str, expected, actual) -> bool:
    if field == "patient_query" and expected and actual:
        return expected.casefold().replace(" ", "") == actual.casefold().replace(" ", "")
    return expected == actual


def score(expected: dict, actual: dict) -> dict:
    wrong = [f for f in FIELDS if not _same(f, expected[f], actual[f])]
    invented = [f for f in wrong if expected[f] in NOTHING]
    # The worst mistake: a believable doctor or date that is not the one asked for.
    dangerous = any(
        f in wrong and expected[f] not in NOTHING and actual[f] not in NOTHING
        for f in ("doctors", "date_from", "date_to")
    )
    return {
        "exact": not wrong,
        "wrong_fields": wrong,
        "invented": invented,
        "wrong_doctor_or_date": dangerous,
    }


def percentile(values: list[float], percent: int) -> float:
    ordered = sorted(values)
    return ordered[math.ceil(len(ordered) * percent / 100) - 1]


def summarize(results: list[dict], price: tuple[float, float] | None) -> dict:
    def rate(test) -> float:
        return sum(1 for r in results if test(r)) / len(results)

    seconds = [r["seconds"] for r in results]
    billed = [r for r in results if "tokens_in" in r]
    cost = None
    if price and billed:
        cost = 1000 * statistics.mean(
            (r["tokens_in"] * price[0] + r["tokens_out"] * price[1]) / 1_000_000 for r in billed
        )
    return {
        "calls": len(results),
        "exact": rate(lambda r: r.get("exact", False)),
        "wrong_doctor_or_date": rate(lambda r: r.get("wrong_doctor_or_date", False)),
        "invented": rate(lambda r: bool(r.get("invented"))),
        "invalid": rate(lambda r: r["outcome"] == "invalid"),
        "failed": rate(lambda r: r["outcome"] == "failed"),
        "median_seconds": statistics.median(seconds),
        "p95_seconds": percentile(seconds, 95),
        "cost_per_1000": cost,
    }


def ask(provider: OpenAICompatibleProvider, case: dict) -> dict:
    """Make one call. Waiting for a rate limit is not the model's fault, so it is not timed."""
    today = date.fromisoformat(case["today"])
    for attempt in range(RATE_LIMIT_WAITS + 1):
        started = time.monotonic()
        try:
            reply = provider.complete(case["text"], today, DOCTORS)
        except RateLimitError as error:
            if attempt < RATE_LIMIT_WAITS:
                time.sleep(_wait_seconds(error))
                continue
            return {"outcome": "failed", "seconds": 0.0, "error": "rate limit"}
        except (OpenAIError, ValueError) as error:
            seconds = time.monotonic() - started
            return {"outcome": "failed", "seconds": seconds, "error": type(error).__name__}
        break
    result = {"outcome": "ok", "seconds": time.monotonic() - started}
    if reply.usage:
        result["tokens_in"] = reply.usage.prompt_tokens
        # The total includes hidden reasoning tokens, which are billed as output.
        result["tokens_out"] = reply.usage.total_tokens - reply.usage.prompt_tokens
    content = reply.choices[0].message.content if reply.choices else None
    actual = understood(content or "", today)
    if actual is None:
        return {**result, "outcome": "invalid", "reply": content}
    return {**result, **score(case["expected"], actual), "actual": actual}


def _wait_seconds(error: RateLimitError) -> float:
    try:
        return min(float(error.response.headers["retry-after"]), 60) + 1
    except (KeyError, ValueError):
        return 20


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("models", nargs="+", help="provider:model")
    parser.add_argument("--split", choices=["dev", "test"], default="dev")
    parser.add_argument("--runs", type=int, default=1)
    parser.add_argument("--pause", type=float, default=2, help="seconds between calls")
    parser.add_argument("--out", type=Path, help="save every result as JSON")
    options = parser.parse_args()

    keys = {"groq": settings.groq_api_key, "gemini": settings.gemini_api_key}
    cases = [case for case in CASES if case["split"] == options.split]
    saved = {}
    for name in options.models:
        provider_name, model = name.split(":", 1)
        key = keys[provider_name].get_secret_value()
        provider = OpenAICompatibleProvider(PROVIDERS[provider_name][0], key, model)
        results = []
        for run in range(options.runs):
            for case in cases:
                result = {"run": run, "id": case["id"], **ask(provider, case)}
                results.append(result)
                if not result.get("exact"):
                    detail = result.get("wrong_fields") or result.get("error")
                    print(f"  {model} #{case['id']} {result['outcome']}: {detail}", flush=True)
                time.sleep(options.pause)
        summary = summarize(results, PRICES.get(model))
        saved[name] = {"summary": summary, "results": results}
        print(f"{name}: {json.dumps(summary)}", flush=True)
        if options.out:
            options.out.write_text(json.dumps(saved, indent=1))


if __name__ == "__main__":
    main()

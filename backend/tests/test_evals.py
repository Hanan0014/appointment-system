import json
from collections import Counter
from datetime import date

import pytest

from app.ai.intent import BookingIntent
from app.services.booking import ALLOWED_DURATIONS
from evals.run_evals import CASES, DOCTORS, percentile, score, summarize, understood

TODAY = date(2026, 12, 3)
EXPECTED = {
    "doctors": [1], "date_from": "2026-12-04", "date_to": "2026-12-04",
    "part_of_day": "any", "duration_min": 30, "patient_query": None,
}


def reply(**changes):
    values = {
        "doctor_id": 1, "specialty": None, "date_from": "2026-12-04", "date_to": None,
        "part_of_day": None, "duration_min": 30, "patient_query": None, "reason": None,
    }
    return json.dumps({**values, **changes})


def got(**changes):
    return understood(reply(**changes), TODAY)


def test_reply_is_compared_after_the_apps_own_checks():
    assert got() == EXPECTED
    assert got(doctor_id=99)["doctors"] == []
    assert got(doctor_id=None, specialty="cardiology")["doctors"] == [1, 6]
    assert got(duration_min=20)["duration_min"] is None
    assert got(date_from="2026-12-01")["date_from"] is None


def test_unusable_reply():
    assert understood("not json", TODAY) is None


def test_exact_match():
    assert score(EXPECTED, got()) == {
        "exact": True, "wrong_fields": [], "invented": [], "wrong_doctor_or_date": False,
    }


def test_patient_name_ignores_case_and_spaces():
    expected = {**EXPECTED, "patient_query": "0491 570 006"}
    assert score(expected, got(patient_query="0491570006"))["exact"]
    expected = {**EXPECTED, "patient_query": "Nimal"}
    assert score(expected, got(patient_query="nimal"))["exact"]


@pytest.mark.parametrize(
    "changes, wrong, invented, dangerous",
    [
        ({"doctor_id": 2}, ["doctors"], [], True),
        ({"date_from": "2026-12-05"}, ["date_from", "date_to"], [], True),
        ({"doctor_id": None}, ["doctors"], [], False),
        ({"date_from": None}, ["date_from", "date_to"], [], False),
        ({"part_of_day": "morning"}, ["part_of_day"], ["part_of_day"], False),
        ({"patient_query": "Bob"}, ["patient_query"], ["patient_query"], False),
        ({"duration_min": 45}, ["duration_min"], [], False),
    ],
)
def test_kinds_of_mistake(changes, wrong, invented, dangerous):
    result = score(EXPECTED, got(**changes))

    assert result["exact"] is False
    assert result["wrong_fields"] == wrong
    assert result["invented"] == invented
    assert result["wrong_doctor_or_date"] is dangerous


def test_invented_doctor_counts_as_invented_not_wrong():
    result = score({**EXPECTED, "doctors": []}, got())

    assert result["invented"] == ["doctors"]


def test_summary_counts_failures_against_the_model():
    good = {"outcome": "ok", "seconds": 1.0, "tokens_in": 100, "tokens_out": 10}
    results = [
        {**good, **score(EXPECTED, got())},
        {**good, **score(EXPECTED, got(doctor_id=2))},
        {"outcome": "failed", "seconds": 15.0},
        {"outcome": "invalid", "seconds": 1.0, "tokens_in": 100, "tokens_out": 10},
    ]

    summary = summarize(results, price=(1.0, 2.0))

    assert summary["calls"] == 4
    assert summary["exact"] == 0.25
    assert summary["wrong_doctor_or_date"] == 0.25
    assert summary["failed"] == 0.25
    assert summary["invalid"] == 0.25
    assert summary["cost_per_1000"] == pytest.approx(0.12)


def test_percentile():
    assert percentile([3, 1, 2], 50) == 2
    assert percentile(list(range(1, 101)), 95) == 95
    assert percentile([7], 95) == 7


# The cases themselves


def test_cases_are_well_formed():
    assert Counter(case["split"] for case in CASES) == {"dev": 40, "test": 20}
    assert len({case["text"] + case["today"] for case in CASES}) == 60
    ids = {doctor["id"] for doctor in DOCTORS}
    for case in CASES:
        expected, today = case["expected"], date.fromisoformat(case["today"])
        assert set(expected["doctors"]) <= ids
        assert expected["duration_min"] in (None, *ALLOWED_DURATIONS)
        if expected["date_from"]:
            start = date.fromisoformat(expected["date_from"])
            assert today <= start <= date.fromisoformat(expected["date_to"])


@pytest.mark.parametrize("case", CASES, ids=lambda case: str(case["id"]))
def test_every_expected_answer_can_be_reached(case):
    """A perfect reply must score as exact, or the case is impossible."""
    expected = case["expected"]
    doctors = [d for d in DOCTORS if d["id"] in expected["doctors"]]
    intent = BookingIntent(
        doctor_id=doctors[0]["id"] if len(doctors) == 1 else None,
        specialty=doctors[0]["specialty"] if len(doctors) > 1 else None,
        reason=None,
        **{k: v for k, v in expected.items() if k != "doctors"},
    )

    result = understood(intent.model_dump_json(), date.fromisoformat(case["today"]))
    assert score(expected, result)["exact"]

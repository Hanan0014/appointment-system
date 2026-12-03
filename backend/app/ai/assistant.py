"""Turns a request into real free slots. The model's reply is never trusted."""

from datetime import date, datetime, time, timedelta

from pydantic import BaseModel, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.intent import BookingIntent, LLMProvider, ProviderError
from app.clock import utc_to_local
from app.models import Doctor
from app.schemas import UtcOutput
from app.services.booking import ALLOWED_DURATIONS, free_slots

MAX_SLOTS = 5
MAX_SEARCH_DAYS = 14
MAX_DAYS_AHEAD = 365
MAX_TEXT = 200
NOON = time(12)


class AssistantSlot(BaseModel):
    doctor_id: int
    doctor_name: str
    start_at: UtcOutput


class AssistantResult(BaseModel):
    intent: BookingIntent
    missing: list[str]
    slots: list[AssistantSlot]
    message: str


def parse_request(
    db: Session, provider: LLMProvider, text: str, now: datetime
) -> AssistantResult:
    today = utc_to_local(now).date()
    doctors = list(db.scalars(select(Doctor).where(Doctor.active).order_by(Doctor.id)))
    doctor_list = [{"id": d.id, "name": d.name, "specialty": d.specialty} for d in doctors]
    try:
        reply = provider.extract(text, today, doctor_list)
        intent = BookingIntent.model_validate_json(reply)
    except ProviderError:
        return _nothing("The assistant is unavailable. Please book manually.")
    except ValidationError:
        return _nothing("Sorry, I could not understand that. Please rephrase it.")

    matches = clean_intent(intent, doctors, today)
    checks = {
        "doctor": matches, "date": intent.date_from, "duration": intent.duration_min,
    }
    missing = [name for name, value in checks.items() if not value]
    if missing:
        message = f"Please add: {', '.join(missing)}."
        return AssistantResult(intent=intent, missing=missing, slots=[], message=message)

    slots = _find_slots(db, intent, matches, now)
    if slots:
        message = f"Found {len(slots)} free time{'s' if len(slots) > 1 else ''}."
    else:
        message = "No free times match. Try another date, time or doctor."
    return AssistantResult(intent=intent, missing=[], slots=slots, message=message)


def clean_intent(intent: BookingIntent, doctors: list[Doctor], today: date) -> list[Doctor]:
    """Clear every value that is not allowed, and return the doctors to search."""
    matches = _clean_doctor(intent, doctors)
    _clean_dates(intent, today)
    _clean_details(intent)
    return matches


def _nothing(message: str) -> AssistantResult:
    empty = BookingIntent.model_construct(**dict.fromkeys(BookingIntent.model_fields))
    return AssistantResult(intent=empty, missing=["everything"], slots=[], message=message)


def _clean_doctor(intent: BookingIntent, doctors: list[Doctor]) -> list[Doctor]:
    """Return the doctors to search. Clear any doctor or specialty that is not real."""
    wanted = (intent.specialty or "").strip().casefold()
    by_specialty = [d for d in doctors if d.specialty.casefold() == wanted]
    named = [d for d in doctors if d.id == intent.doctor_id]
    if not by_specialty:
        intent.specialty = None
    if not named:
        intent.doctor_id = None
        return by_specialty
    if by_specialty and named[0] not in by_specialty:
        # "Dr Perera the GP" when Dr Perera is a cardiologist: ask, do not guess.
        intent.doctor_id = intent.specialty = None
        return []
    return named


def _clean_dates(intent: BookingIntent, today: date) -> None:
    start, end = intent.date_from, intent.date_to
    if start is None or not today <= start <= today + timedelta(days=MAX_DAYS_AHEAD):
        intent.date_from = intent.date_to = None
        return
    last_day = start + timedelta(days=MAX_SEARCH_DAYS - 1)
    intent.date_to = min(max(end or start, start), last_day)


def _clean_details(intent: BookingIntent) -> None:
    if intent.duration_min not in ALLOWED_DURATIONS:
        intent.duration_min = None
    for field in ("patient_query", "reason"):
        value = (getattr(intent, field) or "").replace("\x00", "").strip()
        setattr(intent, field, value[:MAX_TEXT] or None)


def _find_slots(
    db: Session, intent: BookingIntent, doctors: list[Doctor], now: datetime
) -> list[AssistantSlot]:
    found: list[AssistantSlot] = []
    day = intent.date_from
    while day <= intent.date_to and len(found) < MAX_SLOTS:
        for doctor in doctors:
            for start in free_slots(db, doctor.id, day, intent.duration_min, now=now):
                if _in_part_of_day(start, intent.part_of_day):
                    found.append(
                        AssistantSlot(
                            doctor_id=doctor.id, doctor_name=doctor.name, start_at=start
                        )
                    )
        day += timedelta(days=1)
    found.sort(key=lambda slot: (slot.start_at, slot.doctor_id))
    return found[:MAX_SLOTS]


def _in_part_of_day(start: datetime, part: str | None) -> bool:
    is_morning = utc_to_local(start).time() < NOON
    if part == "morning":
        return is_morning
    if part == "afternoon":
        return not is_morning
    return True

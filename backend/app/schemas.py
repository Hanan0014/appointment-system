"""Shapes of API requests and responses."""

import re
from datetime import UTC, date, datetime, time
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
    model_validator,
)

from app.clock import utc_now, utc_to_local
from app.services.booking import ALLOWED_DURATIONS, SLOT_MINUTES


def no_null_characters(value: str) -> str:
    if "\x00" in value:  # Postgres cannot store them
        raise ValueError("Null characters are not allowed")
    return value


def _not_blank(value: str) -> str:
    if not value:
        raise ValueError("Cannot be blank")
    return value


def _looks_like_email(value: str) -> str:
    # A simple check for typing mistakes. Only sending an email can prove it is real.
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
        raise ValueError("Enter a valid email address")
    return value


def _not_in_future(value: date) -> date:
    if value > utc_to_local(utc_now()).date():
        raise ValueError("Date of birth cannot be in the future")
    return value


def _allowed_duration(value: int) -> int:
    if value not in ALLOWED_DURATIONS:
        raise ValueError("Duration must be 15, 30, 45 or 60 minutes")
    return value


def _on_grid(value: time) -> time:
    if value.tzinfo or value.minute % SLOT_MINUTES or value.second or value.microsecond:
        raise ValueError("Use a clinic time on a 15-minute boundary, such as 09:15")
    return value


def _to_naive_utc(value: datetime) -> datetime:
    # Checked before converting, because converting year 1 or 9999 can overflow.
    if not 2000 <= value.year <= 2100:
        raise ValueError("Date is out of range")
    return value.astimezone(UTC).replace(tzinfo=None)


def _format_utc(value: datetime) -> str:
    """Add the Z that tells browsers this is UTC, not local time."""
    return value.replace(tzinfo=UTC).isoformat().replace("+00:00", "Z")


# The upper limit is the largest id a Postgres integer column can hold.
Id = Annotated[int, Field(ge=1, le=2**31 - 1)]
Text = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=200),
    AfterValidator(_not_blank),
    AfterValidator(no_null_characters),
]
Email = Annotated[Text, AfterValidator(_looks_like_email)]
SearchText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=200),
    AfterValidator(no_null_characters),
]
BirthDate = Annotated[date, Field(ge=date(1900, 1, 1)), AfterValidator(_not_in_future)]
Duration = Annotated[int, AfterValidator(_allowed_duration)]
# A sensible range, so date arithmetic can never overflow.
ClinicDate = Annotated[date, Field(ge=date(2000, 1, 1), le=date(2100, 12, 31))]
# Input must say its offset. After this, the rest of the app sees naive UTC.
UtcInput = Annotated[AwareDatetime, AfterValidator(_to_naive_utc)]
# The formats below apply to JSON only, so Python code still gets real times.
ClinicTime = Annotated[
    time,
    AfterValidator(_on_grid),
    PlainSerializer(lambda value: value.strftime("%H:%M"), when_used="json"),
]
UtcOutput = Annotated[datetime, PlainSerializer(_format_utc, when_used="json")]


class Output(BaseModel):
    """Base for responses that are read straight from database rows."""

    model_config = ConfigDict(from_attributes=True)


class DoctorCreate(BaseModel):
    name: Text
    specialty: Text
    email: Email | None = None
    phone: Text | None = None


class DoctorUpdate(BaseModel):
    """Leave a field out to keep it. The defaults are never saved."""

    name: Text = ""
    specialty: Text = ""
    active: bool = True
    email: Email | None = None
    phone: Text | None = None


class DoctorOut(Output):
    id: int
    name: str
    specialty: str
    active: bool
    email: str | None
    phone: str | None


class HoursBlock(Output):
    weekday: int = Field(ge=0, le=6)  # 0 is Monday
    start_time: ClinicTime
    end_time: ClinicTime

    @model_validator(mode="after")
    def end_after_start(self) -> Self:
        if self.end_time <= self.start_time:
            raise ValueError("End time must be after start time")
        return self


def _no_overlaps(blocks: list[HoursBlock]) -> list[HoursBlock]:
    ordered = sorted(blocks, key=lambda b: (b.weekday, b.start_time))
    for first, second in zip(ordered, ordered[1:]):
        if first.weekday == second.weekday and second.start_time < first.end_time:
            raise ValueError("Working hours on the same day must not overlap")
    return ordered


WeeklyHours = Annotated[list[HoursBlock], Field(max_length=100), AfterValidator(_no_overlaps)]


class Availability(BaseModel):
    slots: list[UtcOutput]


class PatientCreate(BaseModel):
    full_name: Text
    phone: Text
    date_of_birth: BirthDate
    email: Email | None = None


class PatientUpdate(BaseModel):
    """Leave a field out to keep it. The defaults are never saved."""

    full_name: Text = ""
    phone: Text = ""
    date_of_birth: BirthDate = date(1900, 1, 1)
    email: Email | None = None


class PatientOut(Output):
    id: int
    full_name: str
    phone: str
    date_of_birth: date
    email: str | None


class AppointmentCreate(BaseModel):
    doctor_id: Id
    patient_id: Id
    start_at: UtcInput
    duration_min: int  # the booking service decides which durations are allowed
    reason: Text


class AppointmentMove(BaseModel):
    start_at: UtcInput
    duration_min: int


class AppointmentOut(BaseModel):
    id: int
    doctor_id: int
    doctor_name: str
    patient_id: int
    patient_name: str
    start_at: UtcOutput
    end_at: UtcOutput
    reason: str
    status: str
    booked_by: str | None
    changed_by: str | None


class MessageOut(Output):
    id: int
    created_at: UtcOutput
    event: str
    recipient_type: str
    recipient_name: str
    channel: str | None
    address: str | None
    body: str
    status: str
    appointment_id: int | None
    patient_id: int | None
    doctor_id: int | None
    sent_by: str | None = None

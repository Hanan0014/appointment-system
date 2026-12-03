"""Every availability and booking rule. All datetimes here are naive UTC."""

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.clock import day_bounds_utc, local_to_utc, utc_now
from app.models import Appointment, Doctor, WorkingHours

ALLOWED_DURATIONS = (15, 30, 45, 60)
SLOT_MINUTES = 15


class BookingError(Exception):
    """A booking rule was broken. The message is shown to the receptionist."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class NotFoundError(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def free_slots(
    db: Session, doctor_id: int, day: date, duration_min: int, now: datetime | None = None
) -> list[datetime]:
    """Return every start time that is free for this doctor on a clinic-local day."""
    now = now or utc_now()
    _check_duration(duration_min)
    doctor = db.get(Doctor, doctor_id)
    if doctor is None:
        raise NotFoundError("Doctor not found.")
    if not doctor.active:
        return []

    day_start, day_end = day_bounds_utc(day)
    busy = db.execute(
        select(Appointment.start_at, Appointment.end_at).where(
            Appointment.doctor_id == doctor_id,
            *_active_overlap(day_start, day_end),
        )
    ).all()

    duration = timedelta(minutes=duration_min)
    slots = []
    for block_start, block_end in _working_blocks(db, doctor_id, day):
        start = block_start
        while start + duration <= block_end:
            clash = any(b.start_at < start + duration and b.end_at > start for b in busy)
            if start >= now and not clash:
                slots.append(start)
            start += timedelta(minutes=SLOT_MINUTES)
    return slots


def _check_duration(duration_min: int) -> None:
    if duration_min not in ALLOWED_DURATIONS:
        raise BookingError("Duration must be 15, 30, 45 or 60 minutes.")


def _working_blocks(db: Session, doctor_id: int, day: date) -> list[tuple[datetime, datetime]]:
    """Return the doctor's working blocks on this clinic-local day, converted to UTC."""
    rows = db.scalars(
        select(WorkingHours)
        .where(WorkingHours.doctor_id == doctor_id, WorkingHours.weekday == day.weekday())
        .order_by(WorkingHours.start_time)
    )
    return [(local_to_utc(day, r.start_time), local_to_utc(day, r.end_time)) for r in rows]


def _active_overlap(start: datetime, end: datetime) -> tuple:
    """Conditions for a non-cancelled appointment that overlaps [start, end)."""
    return (
        Appointment.status != "cancelled",
        Appointment.start_at < end,
        Appointment.end_at > start,
    )

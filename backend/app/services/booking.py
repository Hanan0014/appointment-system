"""Every availability and booking rule. All datetimes here are naive UTC."""

from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.clock import day_bounds_utc, local_to_utc, utc_now, utc_to_local
from app.models import Appointment, Doctor, Patient, WorkingHours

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
    db: Session,
    doctor_id: int,
    day: date,
    duration_min: int,
    now: datetime | None = None,
    exclude_id: int | None = None,
) -> list[datetime]:
    """Return every start time that is free for this doctor on a clinic-local day.

    exclude_id is an appointment being moved, so its own time counts as free.
    """
    now = now or utc_now()
    _check_duration(duration_min)
    doctor = _get_doctor(db, doctor_id)
    if not doctor.active:
        return []

    day_start, day_end = day_bounds_utc(day)
    query = select(Appointment.start_at, Appointment.end_at).where(
        Appointment.doctor_id == doctor_id,
        *_active_overlap(day_start, day_end),
    )
    if exclude_id is not None:
        query = query.where(Appointment.id != exclude_id)
    busy = db.execute(query).all()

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


def validate_booking(
    db: Session,
    doctor_id: int,
    patient_id: int,
    start_at: datetime,
    duration_min: int,
    exclude_id: int | None = None,
    now: datetime | None = None,
) -> None:
    """Raise if any rule is broken. exclude_id is an appointment being moved."""
    now = now or utc_now()
    doctor = _get_doctor(db, doctor_id)
    _get_patient(db, patient_id)

    if not doctor.active:
        raise BookingError("This doctor is not active.")
    _check_duration(duration_min)
    local_start = utc_to_local(start_at)
    if local_start.minute % SLOT_MINUTES or local_start.second or local_start.microsecond:
        raise BookingError("Start time must be on a 15-minute boundary.")
    if start_at < now:
        raise BookingError("Appointments cannot be booked in the past.")

    end_at = start_at + timedelta(minutes=duration_min)
    blocks = _working_blocks(db, doctor_id, local_start.date())
    if not any(start <= start_at and end_at <= end for start, end in blocks):
        raise BookingError("This time is outside the doctor's working hours.")

    if _has_clash(db, Appointment.doctor_id == doctor_id, start_at, end_at, exclude_id):
        raise BookingError("The doctor already has an appointment at this time.")
    if _has_clash(db, Appointment.patient_id == patient_id, start_at, end_at, exclude_id):
        raise BookingError("The patient already has an appointment at this time.")


def book(
    db: Session,
    doctor_id: int,
    patient_id: int,
    start_at: datetime,
    duration_min: int,
    reason: str,
    now: datetime | None = None,
    user_id: int | None = None,
) -> Appointment:
    _lock_people(db, doctor_id, patient_id)
    validate_booking(db, doctor_id, patient_id, start_at, duration_min, now=now)
    appointment = Appointment(
        doctor_id=doctor_id,
        patient_id=patient_id,
        start_at=start_at,
        end_at=start_at + timedelta(minutes=duration_min),
        reason=reason,
        created_by=user_id,
        updated_by=user_id,
    )
    db.add(appointment)
    _commit_booking(db)
    return appointment


def reschedule(
    db: Session,
    appointment_id: int,
    start_at: datetime,
    duration_min: int,
    now: datetime | None = None,
    user_id: int | None = None,
) -> Appointment:
    # Doctor and patient never change, so it is safe to read them before locking.
    unlocked = db.get(Appointment, appointment_id)
    if unlocked is None:
        raise NotFoundError("Appointment not found.")
    _lock_people(db, unlocked.doctor_id, unlocked.patient_id)
    appointment = _get_booked(db, appointment_id)
    validate_booking(
        db,
        appointment.doctor_id,
        appointment.patient_id,
        start_at,
        duration_min,
        exclude_id=appointment.id,
        now=now,
    )
    appointment.start_at = start_at
    appointment.end_at = start_at + timedelta(minutes=duration_min)
    appointment.updated_by = user_id
    _commit_booking(db)
    return appointment


def cancel(db: Session, appointment_id: int, user_id: int | None = None) -> Appointment:
    appointment = _get_booked(db, appointment_id)
    appointment.status = "cancelled"
    appointment.updated_by = user_id
    db.commit()
    return appointment


def complete(
    db: Session, appointment_id: int, now: datetime | None = None, user_id: int | None = None
) -> Appointment:
    now = now or utc_now()
    appointment = _get_booked(db, appointment_id)
    if now < appointment.start_at:
        raise BookingError("An appointment cannot be completed before it starts.")
    appointment.status = "completed"
    appointment.updated_by = user_id
    db.commit()
    return appointment


def _get_booked(db: Session, appointment_id: int) -> Appointment:
    """Lock the appointment and re-read it, so a stale status is never trusted."""
    appointment = db.get(
        Appointment, appointment_id, with_for_update=True, populate_existing=True
    )
    if appointment is None:
        raise NotFoundError("Appointment not found.")
    if appointment.status != "booked":
        raise BookingError(f"This appointment is already {appointment.status}.")
    return appointment


def _lock_people(db: Session, doctor_id: int, patient_id: int) -> None:
    """Make other bookings for this doctor or patient wait until we commit.

    Always doctor then patient, so two requests cannot wait on each other.
    Postgres only: SQLite ignores FOR UPDATE.
    """
    for model, id in ((Doctor, doctor_id), (Patient, patient_id)):
        db.get(model, id, with_for_update=True, populate_existing=True)


def _commit_booking(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as error:
        # The unique index caught another request that saved this start first.
        db.rollback()
        raise BookingError("That slot was just taken.") from error


def _get_doctor(db: Session, doctor_id: int) -> Doctor:
    doctor = db.get(Doctor, doctor_id)
    if doctor is None:
        raise NotFoundError("Doctor not found.")
    return doctor


def _get_patient(db: Session, patient_id: int) -> Patient:
    patient = db.get(Patient, patient_id)
    if patient is None:
        raise NotFoundError("Patient not found.")
    return patient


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


def _has_clash(
    db: Session, who, start: datetime, end: datetime, exclude_id: int | None
) -> bool:
    """Check one doctor's or one patient's appointments, chosen by the who condition."""
    query = select(Appointment.id).where(who, *_active_overlap(start, end))
    if exclude_id is not None:
        query = query.where(Appointment.id != exclude_id)
    return db.scalars(query.limit(1)).first() is not None

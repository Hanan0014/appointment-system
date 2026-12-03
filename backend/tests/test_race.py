"""Two receptionists act at the same moment, each with their own session.

SQLite ignores row locks, so these tests prove the unique index and the status
re-check. The row locks themselves must be tested on Postgres.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time, timedelta
from threading import Barrier

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.clock import local_to_utc
from app.db import Base, make_engine
from app.models import Appointment, Doctor, Patient, WorkingHours
from app.services import booking

MON = date(2026, 12, 7)
NOW = datetime(2026, 12, 1)
NINE = local_to_utc(MON, time(9))


@pytest.fixture
def engine(tmp_path):
    # A real file, because threads need separate connections to one database.
    engine = make_engine(f"sqlite:///{tmp_path}/race.db")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add(Doctor(id=1, name="Dr A", specialty="GP"))
        for id in (1, 2):
            db.add(Patient(id=id, full_name="Pat", phone="04", date_of_birth=date(1990, 1, 1)))
        db.flush()
        db.add(WorkingHours(doctor_id=1, weekday=0, start_time=time(9), end_time=time(12)))
        db.commit()
    yield engine
    engine.dispose()


def wait_after_validation(monkeypatch):
    """Hold both threads until each has passed validation, so they really race."""
    barrier = Barrier(2, timeout=5)
    real_validate = booking.validate_booking

    def validate_then_wait(*args, **kwargs):
        real_validate(*args, **kwargs)
        barrier.wait()

    monkeypatch.setattr(booking, "validate_booking", validate_then_wait)


def run_together(*actions):
    """Run each action in its own thread and return the sorted outcomes."""

    def run(action):
        try:
            action()
            return "ok"
        except booking.BookingError as error:
            return error.message

    with ThreadPoolExecutor(len(actions)) as pool:
        return sorted(pool.map(run, actions))


def test_index_blocks_second_active_start(engine):
    def row(patient_id):
        return Appointment(
            doctor_id=1, patient_id=patient_id, start_at=NINE,
            end_at=NINE + timedelta(minutes=30), reason="Check",
        )

    with Session(engine) as db:
        db.add_all([row(1), row(2)])
        with pytest.raises(IntegrityError):
            db.commit()


def test_two_threads_book_same_slot(engine, monkeypatch):
    wait_after_validation(monkeypatch)

    def book_for(patient_id):
        with Session(engine) as db:
            booking.book(db, 1, patient_id, NINE, 30, "Check", now=NOW)

    outcomes = run_together(lambda: book_for(1), lambda: book_for(2))

    assert outcomes == ["That slot was just taken.", "ok"]
    with Session(engine) as db:
        assert db.query(Appointment).count() == 1


def test_two_threads_reschedule_to_same_slot(engine, monkeypatch):
    with Session(engine) as db:
        first = booking.book(db, 1, 1, NINE, 30, "Check", now=NOW).id
        second = booking.book(db, 1, 2, NINE + timedelta(hours=1), 30, "Check", now=NOW).id
    wait_after_validation(monkeypatch)
    target = NINE + timedelta(hours=2)

    def move(appointment_id):
        with Session(engine) as db:
            booking.reschedule(db, appointment_id, target, 30, now=NOW)

    outcomes = run_together(lambda: move(first), lambda: move(second))

    assert outcomes == ["That slot was just taken.", "ok"]


def test_session_is_usable_after_losing_the_race(engine, monkeypatch):
    monkeypatch.setattr(booking, "validate_booking", lambda *args, **kwargs: None)
    with Session(engine) as db:
        booking.book(db, 1, 1, NINE, 30, "Check", now=NOW)
        with pytest.raises(booking.BookingError):
            booking.book(db, 1, 2, NINE, 30, "Check", now=NOW)

        assert db.query(Appointment).count() == 1


@pytest.mark.parametrize("action", ["cancel", "reschedule", "complete"])
def test_stale_appointment_is_rechecked(engine, action):
    with Session(engine) as first, Session(engine) as second:
        id = booking.book(first, 1, 1, NINE, 30, "Check", now=NOW).id
        cached = first.get(Appointment, id)  # keeping a reference keeps it cached
        assert cached.status == "booked"
        booking.cancel(second, id)

        with pytest.raises(booking.BookingError, match="already cancelled"):
            if action == "cancel":
                booking.cancel(first, id)
            elif action == "complete":
                booking.complete(first, id, now=NINE)
            else:
                booking.reschedule(first, id, NINE + timedelta(hours=1), 30, now=NOW)


def test_doctor_is_locked_before_patient_and_appointment(engine, monkeypatch):
    locked = []
    real_get = Session.get

    def spy(self, model, id, **options):
        if options.get("with_for_update"):
            locked.append(model.__name__)
        return real_get(self, model, id, **options)

    monkeypatch.setattr(Session, "get", spy)
    with Session(engine) as db:
        id = booking.book(db, 1, 1, NINE, 30, "Check", now=NOW).id
        assert locked == ["Doctor", "Patient"]

        locked.clear()
        booking.reschedule(db, id, NINE + timedelta(hours=1), 30, now=NOW)
        assert locked == ["Doctor", "Patient", "Appointment"]

        locked.clear()
        booking.cancel(db, id)
        assert locked == ["Appointment"]

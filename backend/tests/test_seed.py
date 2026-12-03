from datetime import date, datetime, time, timedelta

import pytest
from sqlalchemy import select

import seed
from app.clock import local_to_utc, utc_to_local
from app.models import Appointment, Doctor, Patient, User, WorkingHours
from app.security import verify_password
from app.services.booking import complete
from tests.conftest import FAST_HASH

# Wednesday 2 December 2026, 10:00 am in Melbourne
NOW = local_to_utc(date(2026, 12, 2), time(10))


@pytest.fixture(autouse=True)
def fast_hash(monkeypatch):
    monkeypatch.setattr(seed, "hash_password", lambda password: FAST_HASH)


def upcoming(db, now=NOW):
    return db.scalars(
        select(Appointment).where(Appointment.start_at >= now).order_by(Appointment.start_at)
    ).all()


def past(db, now=NOW):
    return db.scalars(select(Appointment).where(Appointment.start_at < now)).all()


def count(db, model):
    return db.query(model).count()


def test_creates_demo_login(db):
    seed.seed(db, NOW)

    user = db.scalar(select(User))
    assert user.email == "reception@clinic.test"
    assert verify_password("demo1234", user.password_hash)


def test_creates_doctors_and_patients(db):
    seed.seed(db, NOW)

    specialties = {d.specialty for d in db.scalars(select(Doctor))}
    assert specialties == {"GP", "Cardiology", "Dermatology", "Orthopaedics"}
    assert db.scalar(select(Doctor).where(Doctor.name == "Dr Perera")) is not None
    assert count(db, Patient) == 10
    assert db.scalar(select(Patient).where(Patient.full_name.startswith("Nimal"))) is not None


def test_every_doctor_works_weekdays_and_one_has_a_split_shift(db):
    seed.seed(db, NOW)

    blocks_per_day = []
    for doctor in db.scalars(select(Doctor)):
        hours = db.scalars(select(WorkingHours).where(WorkingHours.doctor_id == doctor.id)).all()
        assert {h.weekday for h in hours} == {0, 1, 2, 3, 4}
        blocks_per_day.append(len(hours) / 5)
    assert sorted(blocks_per_day) == [1, 1, 1, 2]


def test_three_appointments_on_each_of_15_working_days(db):
    seed.seed(db, NOW)

    days = {}
    for appointment in upcoming(db):
        day = utc_to_local(appointment.start_at).date()
        days[day] = days.get(day, 0) + 1
    assert list(days.values()) == [3] * 15
    assert all(day.weekday() < 5 for day in days)
    assert min(days) == date(2026, 12, 2)  # today is not empty


def test_three_past_appointments_can_be_completed(db):
    seed.seed(db, NOW)

    appointments = past(db)
    assert len(appointments) == 3
    for appointment in appointments:
        assert appointment.status == "booked"
        assert utc_to_local(appointment.start_at).date() == date(2026, 12, 1)
        complete(db, appointment.id, now=NOW)


@pytest.mark.parametrize(
    "now",
    [
        local_to_utc(date(2026, 12, 5), time(10)),  # Saturday
        local_to_utc(date(2026, 12, 7), time(7)),  # Monday, before opening
        local_to_utc(date(2026, 12, 2), time(16, 50)),  # minutes before closing
        local_to_utc(date(2026, 12, 2), time(23)),  # after closing
        local_to_utc(date(2027, 3, 30), time(10)),  # range crosses a clock change
    ],
)
def test_works_at_any_time(db, now):
    seed.seed(db, now)

    assert len(upcoming(db, now)) == 45
    assert len(past(db, now)) == 3


def test_second_run_changes_nothing(db):
    assert seed.seed(db, NOW) is True
    before = count(db, Appointment)

    assert seed.seed(db, NOW + timedelta(days=30)) is False
    assert count(db, Appointment) == before
    assert count(db, Doctor) == 4

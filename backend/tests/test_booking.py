from datetime import date, datetime, time, timedelta

import pytest

from app.clock import local_to_utc
from app.models import Appointment, Doctor, Patient, WorkingHours
from app.services.booking import BookingError, NotFoundError, free_slots

MON = date(2026, 12, 7)
TUE = date(2026, 12, 8)
NOW = datetime(2026, 12, 1)


def at(hour, minute=0, day=MON):
    return local_to_utc(day, time(hour, minute))


def make_doctor(db, *hours, weekday=0, active=True):
    doctor = Doctor(name="Dr A", specialty="GP", active=active)
    db.add(doctor)
    db.flush()
    for start, end in hours:
        db.add(
            WorkingHours(doctor_id=doctor.id, weekday=weekday, start_time=start, end_time=end)
        )
    db.commit()
    return doctor


def make_patient(db, name="Pat A"):
    patient = Patient(full_name=name, phone="0400000000", date_of_birth=date(1990, 1, 1))
    db.add(patient)
    db.commit()
    return patient


def add_row(db, doctor, patient, start, minutes=30, status="booked"):
    """Insert directly, to set up states the booking rules would refuse."""
    appointment = Appointment(
        doctor_id=doctor.id, patient_id=patient.id, start_at=start,
        end_at=start + timedelta(minutes=minutes), reason="Check", status=status,
    )
    db.add(appointment)
    db.commit()
    return appointment


@pytest.fixture
def doc(db):
    """Dr A works Monday 09:00 to 12:00, clinic time."""
    return make_doctor(db, (time(9), time(12)))


@pytest.fixture
def pat(db):
    return make_patient(db)


# Availability


def test_free_slots_empty_day(db, doc):
    slots = free_slots(db, doc.id, MON, 30, now=NOW)

    assert len(slots) == 11
    assert slots[0] == at(9)
    assert slots[-1] == at(11, 30)


def test_free_slots_skips_booked(db, doc, pat):
    add_row(db, doc, pat, at(9))

    slots = free_slots(db, doc.id, MON, 30, now=NOW)

    assert len(slots) == 9
    assert slots[0] == at(9, 30)


def test_free_slots_ignores_cancelled(db, doc, pat):
    add_row(db, doc, pat, at(9), status="cancelled")

    assert len(free_slots(db, doc.id, MON, 30, now=NOW)) == 11


def test_free_slots_hides_past_today(db, doc):
    assert free_slots(db, doc.id, MON, 30, now=at(10, 5))[0] == at(10, 15)


def test_free_slots_split_shift(db):
    doctor = make_doctor(db, (time(11), time(12)), (time(9), time(10)))

    assert free_slots(db, doctor.id, MON, 60, now=NOW) == [at(9), at(11)]


def test_free_slots_day_off(db, doc):
    assert free_slots(db, doc.id, TUE, 30, now=NOW) == []


def test_free_slots_on_dst_change_day(db):
    doctor = make_doctor(db, (time(9), time(10)), weekday=6)

    slots = free_slots(db, doctor.id, date(2027, 4, 4), 60, now=NOW)

    assert slots == [datetime(2027, 4, 3, 23)]


def test_free_slots_inactive_doctor(db):
    doctor = make_doctor(db, (time(9), time(12)), active=False)

    assert free_slots(db, doctor.id, MON, 30, now=NOW) == []


def test_free_slots_unknown_doctor(db):
    with pytest.raises(NotFoundError):
        free_slots(db, 999, MON, 30, now=NOW)


def test_free_slots_bad_duration(db, doc):
    with pytest.raises(BookingError, match="15, 30, 45 or 60"):
        free_slots(db, doc.id, MON, 20, now=NOW)

from datetime import date, datetime, timedelta

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import Appointment, Doctor, Patient

START = datetime(2026, 12, 6, 22, 0)


@pytest.fixture
def ids(db):
    doctor = Doctor(name="Dr Test", specialty="GP")
    patient = Patient(full_name="Pat Test", phone="0400000000", date_of_birth=date(1990, 1, 1))
    db.add_all([doctor, patient])
    db.commit()
    return doctor.id, patient.id


def make_appointment(ids, **values):
    return Appointment(
        doctor_id=ids[0], patient_id=ids[1], start_at=START,
        end_at=START + timedelta(minutes=30), reason="Check", **values,
    )


def test_defaults(db, ids):
    appointment = make_appointment(ids)
    db.add(appointment)
    db.commit()

    assert appointment.status == "booked"
    assert appointment.created_at is not None
    assert appointment.updated_at is not None
    assert db.get(Doctor, ids[0]).active is True


def test_two_active_appointments_cannot_share_a_start(db, ids):
    db.add_all([make_appointment(ids), make_appointment(ids)])

    with pytest.raises(IntegrityError):
        db.commit()


def test_cancelled_appointment_does_not_hold_the_start(db, ids):
    db.add_all([make_appointment(ids, status="cancelled"), make_appointment(ids)])

    db.commit()

    assert db.query(Appointment).count() == 2


def test_unknown_doctor_is_rejected_by_the_database(db, ids):
    db.add(make_appointment((999, ids[1])))

    with pytest.raises(IntegrityError):
        db.commit()

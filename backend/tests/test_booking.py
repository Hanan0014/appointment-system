from datetime import date, datetime, time, timedelta

import pytest

from app.clock import local_to_utc
from app.models import Appointment, Doctor, Patient, WorkingHours
from app.services.booking import (
    BookingError,
    NotFoundError,
    book,
    cancel,
    complete,
    free_slots,
    reschedule,
)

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


# Booking


def test_book_saves_appointment(db, doc, pat):
    appointment = book(db, doc.id, pat.id, at(9), 30, "Follow-up", now=NOW)

    assert (appointment.start_at, appointment.end_at) == (at(9), at(9, 30))
    assert appointment.status == "booked"
    assert appointment.reason == "Follow-up"
    assert db.query(Appointment).count() == 1


@pytest.mark.parametrize("minutes", [15, 30, 45, 60])
def test_allowed_durations(db, doc, pat, minutes):
    book(db, doc.id, pat.id, at(9), minutes, "Check", now=NOW)


def test_slot_ending_at_shift_end_ok(db, doc, pat):
    book(db, doc.id, pat.id, at(11, 30), 30, "Check", now=NOW)


def test_slot_past_shift_end_rejected(db, doc, pat):
    with pytest.raises(BookingError, match="working hours"):
        book(db, doc.id, pat.id, at(11, 45), 30, "Check", now=NOW)


def test_before_shift_start_rejected(db, doc, pat):
    with pytest.raises(BookingError, match="working hours"):
        book(db, doc.id, pat.id, at(8, 45), 30, "Check", now=NOW)


def test_outside_working_day_rejected(db, doc, pat):
    with pytest.raises(BookingError, match="working hours"):
        book(db, doc.id, pat.id, at(9, day=TUE), 30, "Check", now=NOW)


def test_across_split_shift_gap_rejected(db, pat):
    doctor = make_doctor(db, (time(9), time(10)), (time(10, 30), time(12)))

    with pytest.raises(BookingError, match="working hours"):
        book(db, doctor.id, pat.id, at(9, 45), 60, "Check", now=NOW)


def test_back_to_back_ok(db, doc, pat):
    other = make_patient(db, "Pat B")

    book(db, doc.id, pat.id, at(9, 30), 30, "Check", now=NOW)
    book(db, doc.id, other.id, at(9), 30, "Check", now=NOW)
    book(db, doc.id, other.id, at(10), 30, "Check", now=NOW)


@pytest.mark.parametrize(
    "hour, minute, duration",
    [
        (9, 15, 30),  # covers the start
        (9, 45, 30),  # covers the end
        (9, 30, 30),  # exactly the same
        (9, 45, 15),  # inside
        (9, 15, 60),  # around
    ],
)
def test_doctor_overlap_rejected(db, doc, pat, hour, minute, duration):
    book(db, doc.id, pat.id, at(9, 30), 30, "Check", now=NOW)
    other = make_patient(db, "Pat B")

    with pytest.raises(BookingError, match="doctor already"):
        book(db, doc.id, other.id, at(hour, minute), duration, "Check", now=NOW)
    assert db.query(Appointment).count() == 1


def test_completed_appointment_still_blocks_slot(db, doc, pat):
    add_row(db, doc, pat, at(9), status="completed")

    with pytest.raises(BookingError, match="doctor already"):
        book(db, doc.id, make_patient(db, "Pat B").id, at(9, 15), 30, "Check", now=NOW)


def test_patient_double_booked_rejected(db, doc, pat):
    other_doctor = make_doctor(db, (time(9), time(12)))
    book(db, doc.id, pat.id, at(9), 30, "Check", now=NOW)

    with pytest.raises(BookingError, match="patient already"):
        book(db, other_doctor.id, pat.id, at(9, 15), 30, "Check", now=NOW)


def test_past_rejected(db, doc, pat):
    with pytest.raises(BookingError, match="past"):
        book(db, doc.id, pat.id, at(9), 30, "Check", now=at(9, 1))


def test_starting_exactly_now_ok(db, doc, pat):
    book(db, doc.id, pat.id, at(9), 30, "Check", now=at(9))


def test_bad_duration_rejected(db, doc, pat):
    with pytest.raises(BookingError, match="15, 30, 45 or 60"):
        book(db, doc.id, pat.id, at(9), 20, "Check", now=NOW)


@pytest.mark.parametrize("extra", [timedelta(minutes=10), timedelta(seconds=1)])
def test_off_grid_start_rejected(db, doc, pat, extra):
    with pytest.raises(BookingError, match="15-minute"):
        book(db, doc.id, pat.id, at(9) + extra, 30, "Check", now=NOW)


def test_inactive_doctor_rejected(db, pat):
    doctor = make_doctor(db, (time(9), time(12)), active=False)

    with pytest.raises(BookingError, match="not active"):
        book(db, doctor.id, pat.id, at(9), 30, "Check", now=NOW)


def test_unknown_ids(db, doc, pat):
    with pytest.raises(NotFoundError, match="Doctor"):
        book(db, 999, pat.id, at(9), 30, "Check", now=NOW)
    with pytest.raises(NotFoundError, match="Patient"):
        book(db, doc.id, 999, at(9), 30, "Check", now=NOW)


# Reschedule, cancel and complete


@pytest.fixture
def booked(db, doc, pat):
    return book(db, doc.id, pat.id, at(9), 30, "Check", now=NOW)


def test_cancel_frees_slot(db, doc, pat, booked):
    cancel(db, booked.id)

    assert booked.status == "cancelled"
    book(db, doc.id, pat.id, at(9), 30, "Check", now=NOW)


def test_reschedule_moves_appointment(db, doc, booked):
    reschedule(db, booked.id, at(10), 45, now=NOW)

    assert (booked.start_at, booked.end_at) == (at(10), at(10, 45))
    assert free_slots(db, doc.id, MON, 30, now=NOW)[0] == at(9)


def test_reschedule_excludes_itself(db, booked):
    reschedule(db, booked.id, at(9, 15), 30, now=NOW)

    assert booked.start_at == at(9, 15)


def test_free_slots_can_ignore_the_appointment_being_moved(db, doc, booked):
    book(db, doc.id, make_patient(db, "Pat B").id, at(10), 30, "Check", now=NOW)

    slots = free_slots(db, doc.id, MON, 45, now=NOW, exclude_id=booked.id)

    assert slots[:2] == [at(9), at(9, 15)]  # its own time is free, the other is not
    assert at(9, 45) not in slots


def test_reschedule_into_clash_rejected(db, doc, booked):
    book(db, doc.id, make_patient(db, "Pat B").id, at(10), 30, "Check", now=NOW)

    with pytest.raises(BookingError, match="doctor already"):
        reschedule(db, booked.id, at(9, 45), 30, now=NOW)
    db.refresh(booked)
    assert (booked.start_at, booked.end_at) == (at(9), at(9, 30))


def test_reschedule_into_patient_clash_rejected(db, pat, booked):
    other_doctor = make_doctor(db, (time(9), time(12)))
    book(db, other_doctor.id, pat.id, at(10), 30, "Check", now=NOW)

    with pytest.raises(BookingError, match="patient already"):
        reschedule(db, booked.id, at(10), 30, now=NOW)


def test_reschedule_into_past_rejected(db, booked):
    with pytest.raises(BookingError, match="past"):
        reschedule(db, booked.id, at(9, 30), 30, now=at(10))


def test_complete_before_start_rejected(db, booked):
    with pytest.raises(BookingError, match="before it starts"):
        complete(db, booked.id, now=at(8, 59))

    assert booked.status == "booked"


def test_complete_at_start_ok(db, booked):
    complete(db, booked.id, now=at(9))

    assert booked.status == "completed"


@pytest.mark.parametrize("status", ["cancelled", "completed"])
@pytest.mark.parametrize(
    "action",
    [
        lambda db, id: reschedule(db, id, at(10), 30, now=NOW),
        lambda db, id: cancel(db, id),
        lambda db, id: complete(db, id, now=at(11)),
    ],
    ids=["reschedule", "cancel", "complete"],
)
def test_non_booked_actions_rejected(db, doc, pat, status, action):
    appointment = add_row(db, doc, pat, at(9), status=status)

    with pytest.raises(BookingError, match=status):
        action(db, appointment.id)
    assert appointment.status == status


def test_unknown_appointment(db):
    with pytest.raises(NotFoundError):
        reschedule(db, 999, at(9), 30, now=NOW)
    with pytest.raises(NotFoundError):
        cancel(db, 999)
    with pytest.raises(NotFoundError):
        complete(db, 999, now=NOW)

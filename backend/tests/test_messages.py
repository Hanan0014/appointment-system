"""Automatic messages: written for every booking change and new person, shown in an outbox."""

from datetime import date, datetime, time

import pytest

from app.clock import get_now, local_to_utc
from app.main import app
from app.models import Doctor, Message, Patient, WorkingHours
from app.services import messages

NOW = datetime(2026, 12, 1)
FRIDAY_915 = local_to_utc(date(2026, 12, 11), time(9, 15))
MONDAY_10 = local_to_utc(date(2026, 12, 14), time(10))


@pytest.fixture
def api(auth_client):
    app.dependency_overrides[get_now] = lambda: NOW
    return auth_client


@pytest.fixture
def people(db):
    doctor = Doctor(name="Dr Perera", specialty="Cardiology", email="perera@clinic.test", phone="0491 570 110")
    no_contact = Doctor(name="Dr Quiet", specialty="GP")
    patient = Patient(full_name="Grace Murphy", phone="0491 570 737", date_of_birth=date(1955, 2, 28))
    db.add_all([doctor, no_contact, patient])
    db.flush()
    for d in (doctor, no_contact):
        for weekday in range(5):
            db.add(WorkingHours(doctor_id=d.id, weekday=weekday, start_time=time(9), end_time=time(17)))
    db.commit()
    return doctor, no_contact, patient


def book(api, doctor, patient, start="2026-12-11T09:15:00+11:00", reason="Check up"):
    body = {
        "doctor_id": doctor.id, "patient_id": patient.id, "start_at": start,
        "duration_min": 30, "reason": reason,
    }
    response = api.post("/appointments", json=body)
    assert response.status_code == 201
    return response.json()


def outbox(api, **params):
    response = api.get("/messages", params=params)
    assert response.status_code == 200
    return response.json()


# Wording


def test_booked_wording():
    patient, doctor = messages.booked_text("Grace Murphy", "Dr Perera", "Cardiology", FRIDAY_915, 30, "Check up")

    assert patient == (
        "Hi Grace, your appointment with Dr Perera (Cardiology) is booked for "
        "Friday 11 December 2026 at 9:15 am, Melbourne time, for 30 minutes. "
        "Please arrive 10 minutes early. To change or cancel, please call reception."
    )
    assert doctor == (
        "New appointment: Grace Murphy on Friday 11 December 2026 at 9:15 am, "
        "30 minutes. Description: Check up."
    )


def test_rescheduled_wording():
    patient, doctor = messages.rescheduled_text("Grace Murphy", "Dr Perera", FRIDAY_915, MONDAY_10)

    assert patient == (
        "Hi Grace, your appointment with Dr Perera has moved from Friday 11 December 2026 "
        "at 9:15 am to Monday 14 December 2026 at 10:00 am, Melbourne time. "
        "Please call reception if the new time does not suit."
    )
    assert doctor == (
        "Appointment moved: Grace Murphy, from Friday 11 December 2026 at 9:15 am "
        "to Monday 14 December 2026 at 10:00 am."
    )


def test_cancelled_wording():
    patient, doctor = messages.cancelled_text("Grace Murphy", "Dr Perera", FRIDAY_915)

    assert patient == (
        "Hi Grace, your appointment with Dr Perera on Friday 11 December 2026 at 9:15 am "
        "has been cancelled. Please call reception to book a new time."
    )
    assert doctor == "Appointment cancelled: Grace Murphy on Friday 11 December 2026 at 9:15 am."


def test_welcome_wording():
    assert messages.welcome_patient_text("Grace Murphy").startswith("Welcome to the clinic, Grace.")
    assert "call reception" in messages.welcome_patient_text("Grace Murphy")
    assert messages.welcome_doctor_text("Dr Zed").startswith("Welcome to the clinic, Dr Zed.")
    assert "working hours" in messages.welcome_doctor_text("Dr Zed")


def test_times_are_melbourne_time_in_winter_too():
    winter = local_to_utc(date(2026, 7, 6), time(9))
    patient, _ = messages.cancelled_text("Grace", "Dr A", winter)

    assert "Monday 6 July 2026 at 9:00 am" in patient


# Sent on each change


def test_booking_messages_patient_and_doctor(api, people):
    doctor, _, patient = people

    appointment = book(api, doctor, patient)

    sent = outbox(api, appointment_id=appointment["id"])
    assert [(m["recipient_type"], m["channel"], m["address"], m["event"], m["status"]) for m in sent] == [
        ("patient", "sms", "0491 570 737", "booked", "demo"),
        ("doctor", "email", "perera@clinic.test", "booked", "demo"),
    ]
    assert sent[0]["recipient_name"] == "Grace Murphy"
    assert sent[0]["sent_by"] == "Reception"
    assert sent[0]["created_at"].endswith("Z")


def test_reschedule_messages_both_with_old_and_new_times(api, people):
    doctor, _, patient = people
    appointment = book(api, doctor, patient)

    api.patch(f"/appointments/{appointment['id']}", json={"start_at": "2026-12-14T10:00:00+11:00", "duration_min": 30})

    moved = [m for m in outbox(api, appointment_id=appointment["id"]) if m["event"] == "rescheduled"]
    assert len(moved) == 2
    assert all("9:15 am" in m["body"] and "10:00 am" in m["body"] for m in moved)


def test_cancel_messages_both(api, people):
    doctor, _, patient = people
    appointment = book(api, doctor, patient)

    api.post(f"/appointments/{appointment['id']}/cancel")

    events = [m["event"] for m in outbox(api, appointment_id=appointment["id"])]
    assert events.count("cancelled") == 2


def test_completing_sends_nothing(api, people):
    doctor, _, patient = people
    appointment = book(api, doctor, patient)
    app.dependency_overrides[get_now] = lambda: FRIDAY_915

    api.post(f"/appointments/{appointment['id']}/complete")

    assert len(outbox(api, appointment_id=appointment["id"])) == 2


def test_a_refused_booking_sends_nothing(api, people, db):
    doctor, _, patient = people
    book(api, doctor, patient)

    response = api.post("/appointments", json={
        "doctor_id": doctor.id, "patient_id": patient.id, "start_at": "2026-12-11T09:15:00+11:00",
        "duration_min": 30, "reason": "x",
    })

    assert response.status_code == 409
    assert db.query(Message).count() == 2


def test_doctor_without_contact_details_is_recorded_not_lost(api, people):
    _, no_contact, patient = people

    appointment = book(api, no_contact, patient)

    doctor_message = outbox(api, appointment_id=appointment["id"], recipient="doctor")[0]
    assert (doctor_message["channel"], doctor_message["address"], doctor_message["status"]) == (
        None, None, "no_contact",
    )


def test_doctor_with_only_a_phone_gets_sms(api, people, db):
    doctor, _, patient = people
    doctor.email = None
    db.commit()

    appointment = book(api, doctor, patient)

    doctor_message = outbox(api, appointment_id=appointment["id"], recipient="doctor")[0]
    assert (doctor_message["channel"], doctor_message["address"]) == ("sms", "0491 570 110")


def test_a_message_failure_never_undoes_the_booking(api, people, monkeypatch, db):
    doctor, _, patient = people

    def broken(*args, **kwargs):
        raise RuntimeError("outbox down")

    monkeypatch.setattr(messages, "send_booked", broken)

    book(api, doctor, patient)

    assert db.query(Message).count() == 0
    assert api.get("/appointments", params={"date": "2026-12-11"}).json()[0]["status"] == "booked"


# Welcome


def test_new_patient_is_welcomed(api):
    body = {"full_name": "Yara Test", "phone": "0491 571 804", "date_of_birth": "1999-09-09"}
    patient = api.post("/patients", json=body).json()

    sent = outbox(api, recipient="patient")
    assert len(sent) == 1
    assert (sent[0]["event"], sent[0]["recipient_name"], sent[0]["address"]) == ("welcome", "Yara Test", "0491 571 804")
    assert sent[0]["patient_id"] == patient["id"]


def test_new_doctor_is_welcomed_by_email(api):
    api.post("/doctors", json={"name": "Dr Zed", "specialty": "ENT", "email": "zed@clinic.test"})

    sent = outbox(api, recipient="doctor")
    assert [(m["event"], m["channel"], m["address"]) for m in sent] == [("welcome", "email", "zed@clinic.test")]


def test_editing_a_patient_sends_nothing(api, people):
    _, _, patient = people

    api.patch(f"/patients/{patient.id}", json={"phone": "1"})

    assert outbox(api) == []


# Outbox


def test_newest_first_and_filters(api, people):
    doctor, _, patient = people
    first = book(api, doctor, patient)
    second = book(api, doctor, patient, start="2026-12-14T10:00:00+11:00")

    everything = outbox(api)
    assert [m["appointment_id"] for m in everything] == [second["id"], second["id"], first["id"], first["id"]]
    assert {m["recipient_type"] for m in outbox(api, recipient="patient")} == {"patient"}
    assert api.get("/messages", params={"recipient": "cat"}).status_code == 422


def test_outbox_is_limited_to_100(api, people, db):
    for n in range(105):
        db.add(Message(event="welcome", recipient_type="patient", recipient_name="P", body="x", status="demo"))
    db.commit()

    assert len(outbox(api)) == 100

from datetime import datetime

import pytest

from app.clock import get_now
from app.main import app
from app.models import Appointment

NINE = "2026-12-06T22:00:00Z"  # Monday 7 December 2026, 9:00 am in Melbourne
TEN = "2026-12-06T23:00:00Z"


def set_now(now):
    app.dependency_overrides[get_now] = lambda: now


@pytest.fixture
def api(auth_client):
    set_now(datetime(2026, 12, 1))
    return auth_client


@pytest.fixture
def doctor(api):
    return make_doctor(api, "Dr A")


@pytest.fixture
def patient(api):
    return make_patient(api, "Pat A")


def make_doctor(api, name):
    id = api.post("/doctors", json={"name": name, "specialty": "GP"}).json()["id"]
    hours = [{"weekday": 0, "start_time": "09:00", "end_time": "12:00"}]
    assert api.put(f"/doctors/{id}/working-hours", json=hours).status_code == 200
    return id


def make_patient(api, name):
    body = {"full_name": name, "phone": "0400", "date_of_birth": "1990-01-01"}
    return api.post("/patients", json=body).json()["id"]


def book(api, doctor, patient, start=NINE, duration=30, **changes):
    body = {
        "doctor_id": doctor, "patient_id": patient, "start_at": start,
        "duration_min": duration, "reason": "Follow-up", **changes,
    }
    return api.post("/appointments", json=body)


def listed(api, day="2026-12-07", **params):
    response = api.get("/appointments", params={"date": day, **params})
    assert response.status_code == 200
    return response.json()


def test_book_then_list(api, doctor, patient):
    response = book(api, doctor, patient)

    assert response.status_code == 201
    assert response.json() == {
        "id": 1,
        "doctor_id": doctor,
        "doctor_name": "Dr A",
        "patient_id": patient,
        "patient_name": "Pat A",
        "start_at": NINE,
        "end_at": "2026-12-06T22:30:00Z",
        "reason": "Follow-up",
        "status": "booked",
        "booked_by": "Reception",
        "changed_by": "Reception",
    }
    assert listed(api) == [response.json()]


def test_double_post_same_slot(api, doctor, patient):
    assert book(api, doctor, patient).status_code == 201

    second = book(api, doctor, patient)

    assert second.status_code == 409
    assert second.json() == {"detail": "The doctor already has an appointment at this time."}
    assert len(listed(api)) == 1


def test_offset_input_is_converted(api, db, doctor, patient):
    response = book(api, doctor, patient, start="2026-12-07T09:00:00+11:00")

    assert response.json()["start_at"] == NINE
    assert db.get(Appointment, 1).start_at == datetime(2026, 12, 6, 22)


@pytest.mark.parametrize(
    "start",
    [
        "2026-12-07T09:00:00",  # no offset
        "2026-12-07",
        "soon",
        "9999-12-31T23:59:00Z",
        "0001-01-01T00:00:00+14:00",
        None,
    ],
)
def test_bad_start_422(api, doctor, patient, start):
    assert book(api, doctor, patient, start=start).status_code == 422


@pytest.mark.parametrize(
    "changes",
    [{"reason": " "}, {"reason": "a\x00"}, {"doctor_id": 10**30}, {"patient_id": 0}],
)
def test_bad_booking_422(api, doctor, patient, changes):
    assert book(api, doctor, patient, **changes).status_code == 422


def test_rules_use_the_replaced_clock(api, doctor, patient):
    set_now(datetime(2026, 12, 6, 22, 1))

    response = book(api, doctor, patient)

    assert response.status_code == 409
    assert "past" in response.json()["detail"]


def test_bad_duration_is_409(api, doctor, patient):
    assert book(api, doctor, patient, duration=20).status_code == 409


def test_unknown_people_404(api, doctor, patient):
    assert book(api, 999, patient).status_code == 404
    assert book(api, doctor, 999).status_code == 404


def test_listing_uses_the_clinic_day(api, doctor, patient):
    book(api, doctor, patient)  # still Sunday in UTC

    assert listed(api, "2026-12-06") == []
    assert len(listed(api, "2026-12-07")) == 1
    assert listed(api, "2026-12-08") == []


def test_listing_filters_by_doctor_and_sorts_by_time(api, doctor, patient):
    other = make_doctor(api, "Dr B")
    book(api, doctor, patient, start=TEN)
    book(api, other, patient, start=NINE)

    assert [a["doctor_name"] for a in listed(api)] == ["Dr B", "Dr A"]
    assert [a["doctor_name"] for a in listed(api, doctor_id=doctor)] == ["Dr A"]


def test_listing_bad_date_422(api):
    assert api.get("/appointments", params={"date": "9999-12-31"}).status_code == 422
    assert api.get("/appointments").status_code == 422


def test_availability_excludes_booked(api, doctor, patient):
    book(api, doctor, patient)

    response = api.get(
        f"/doctors/{doctor}/availability", params={"date": "2026-12-07", "duration": 30}
    )

    assert response.json()["slots"][0] == "2026-12-06T22:30:00Z"


def test_availability_can_ignore_the_appointment_being_moved(api, doctor, patient):
    book(api, doctor, patient)
    url = f"/doctors/{doctor}/availability"
    params = {"date": "2026-12-07", "duration": 30, "exclude_appointment_id": 1}

    assert api.get(url, params=params).json()["slots"][0] == NINE
    assert api.get(url, params={**params, "exclude_appointment_id": 0}).status_code == 422


def test_reschedule(api, doctor, patient):
    book(api, doctor, patient)

    response = api.patch("/appointments/1", json={"start_at": TEN, "duration_min": 45})

    assert response.status_code == 200
    assert response.json()["start_at"] == TEN
    assert response.json()["end_at"] == "2026-12-06T23:45:00Z"
    assert response.json()["patient_name"] == "Pat A"


def test_cancel_then_rebook(api, doctor, patient):
    book(api, doctor, patient)

    response = api.post("/appointments/1/cancel")

    assert (response.status_code, response.json()["status"]) == (200, "cancelled")
    assert book(api, doctor, patient).status_code == 201
    assert [a["status"] for a in listed(api)] == ["cancelled", "booked"]


def test_complete_only_after_start(api, doctor, patient):
    book(api, doctor, patient)
    assert api.post("/appointments/1/complete").status_code == 409

    set_now(datetime(2026, 12, 6, 22))
    response = api.post("/appointments/1/complete")

    assert (response.status_code, response.json()["status"]) == (200, "completed")


def test_actions_on_cancelled_are_409(api, doctor, patient):
    book(api, doctor, patient)
    api.post("/appointments/1/cancel")

    move = api.patch("/appointments/1", json={"start_at": TEN, "duration_min": 30})

    assert move.status_code == 409
    assert api.post("/appointments/1/cancel").status_code == 409
    assert api.post("/appointments/1/complete").status_code == 409


def test_unknown_appointment_404(api):
    move = api.patch("/appointments/999", json={"start_at": TEN, "duration_min": 30})

    assert move.status_code == 404
    assert api.post("/appointments/999/cancel").status_code == 404
    assert api.post("/appointments/999/complete").status_code == 404


def test_inactive_doctor_appointments_are_still_listed(api, doctor, patient):
    book(api, doctor, patient)
    api.patch(f"/doctors/{doctor}", json={"active": False})

    assert len(listed(api)) == 1


def test_appointments_record_who_booked_and_changed_them(api, db, user):
    from datetime import date, time

    from app.models import Doctor, Patient, User, WorkingHours
    from app.security import create_token

    doctor = Doctor(name="Dr A", specialty="GP")
    patient = Patient(full_name="P", phone="1", date_of_birth=date(1990, 1, 1))
    db.add_all([doctor, patient])
    db.flush()
    db.add(WorkingHours(doctor_id=doctor.id, weekday=0, start_time=time(9), end_time=time(12)))
    colleague = User(email="b@clinic.test", password_hash="x", name="Second Desk")
    db.add(colleague)
    db.commit()
    body = {
        "doctor_id": doctor.id, "patient_id": patient.id,
        "start_at": "2026-12-06T22:00:00Z", "duration_min": 30, "reason": "x",
    }

    booked = api.post("/appointments", json=body).json()
    assert (booked["booked_by"], booked["changed_by"]) == ("Reception", "Reception")

    api.headers["Authorization"] = f"Bearer {create_token(colleague.id)}"
    cancelled = api.post(f"/appointments/{booked['id']}/cancel").json()
    assert (cancelled["booked_by"], cancelled["changed_by"]) == ("Reception", "Second Desk")

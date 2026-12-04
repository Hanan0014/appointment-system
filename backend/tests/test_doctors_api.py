from datetime import datetime

import pytest

from app.clock import get_now
from app.main import app

MON_9_TO_12 = [{"weekday": 0, "start_time": "09:00", "end_time": "12:00"}]
HUGE = 10**30


@pytest.fixture
def api(auth_client):
    app.dependency_overrides[get_now] = lambda: datetime(2026, 12, 1)
    return auth_client


@pytest.fixture
def doctor_id(api):
    return api.post("/doctors", json={"name": "Dr A", "specialty": "GP"}).json()["id"]


def put_hours(api, doctor_id, hours):
    return api.put(f"/doctors/{doctor_id}/working-hours", json=hours)


def availability(api, doctor_id, date="2026-12-07", duration=30):
    return api.get(
        f"/doctors/{doctor_id}/availability", params={"date": date, "duration": duration}
    )


def test_create_and_list_doctors(api):
    for name in ("Dr B", "Dr A"):
        response = api.post("/doctors", json={"name": f" {name} ", "specialty": "GP"})
        assert response.status_code == 201
        assert response.json()["active"] is True

    assert [d["name"] for d in api.get("/doctors").json()] == ["Dr A", "Dr B"]


def test_edit_changes_only_the_fields_sent(api, doctor_id):
    response = api.patch(f"/doctors/{doctor_id}", json={"active": False})

    assert response.status_code == 200
    assert response.json() == {
        "id": doctor_id, "name": "Dr A", "specialty": "GP", "active": False,
        "email": None, "phone": None,
    }


@pytest.mark.parametrize(
    "body", [{"name": " "}, {"name": None}, {"active": None}, {"name": "a\x00"}, {"name": "x" * 201}]
)
def test_bad_doctor_edit_422(api, doctor_id, body):
    assert api.patch(f"/doctors/{doctor_id}", json=body).status_code == 422


def test_blank_doctor_422(api):
    assert api.post("/doctors", json={"name": " ", "specialty": "GP"}).status_code == 422


def test_put_replaces_all_hours(api, doctor_id):
    put_hours(api, doctor_id, [{"weekday": 4, "start_time": "09:00", "end_time": "10:00"}])

    response = put_hours(api, doctor_id, MON_9_TO_12)

    assert response.status_code == 200
    assert response.json() == MON_9_TO_12
    assert api.get(f"/doctors/{doctor_id}/working-hours").json() == MON_9_TO_12


def test_split_and_touching_blocks_are_allowed(api, doctor_id):
    hours = [
        {"weekday": 0, "start_time": "09:00", "end_time": "10:00"},
        {"weekday": 0, "start_time": "10:00", "end_time": "11:00"},
        {"weekday": 0, "start_time": "13:00", "end_time": "17:00"},
        {"weekday": 1, "start_time": "09:00", "end_time": "10:00"},
    ]

    assert put_hours(api, doctor_id, hours).json() == hours


def test_hours_can_be_sent_in_any_order(api, doctor_id):
    morning, afternoon = block(), block(start="13:00", end="17:00")

    response = put_hours(api, doctor_id, [afternoon, morning])

    assert response.json() == [morning, afternoon]


def block(weekday=0, start="09:00", end="12:00"):
    return {"weekday": weekday, "start_time": start, "end_time": end}


@pytest.mark.parametrize(
    "hours",
    [
        [block(end="09:00")],
        [block(end="08:00")],
        [block(start="09:10")],
        [block(end="11:59")],
        [block(start="09:00:30")],
        [block(start="09:00Z")],
        [block(weekday=7)],
        [block(weekday=-1)],
        [block(), block(start="11:45", end="13:00")],
        [block(start="11:45", end="13:00"), block()],
        [block(), block()],
    ],
    ids=[
        "empty", "backwards", "start off grid", "end off grid", "seconds", "timezone",
        "weekday 7", "weekday -1", "overlap", "overlap unsorted", "duplicate",
    ],
)
def test_bad_working_hours_422(api, doctor_id, hours):
    put_hours(api, doctor_id, MON_9_TO_12)

    assert put_hours(api, doctor_id, hours).status_code == 422
    assert api.get(f"/doctors/{doctor_id}/working-hours").json() == MON_9_TO_12


def test_availability_times_end_in_z(api, doctor_id):
    put_hours(api, doctor_id, MON_9_TO_12)

    slots = availability(api, doctor_id).json()["slots"]

    assert len(slots) == 11
    assert slots[0] == "2026-12-06T22:00:00Z"
    assert all(slot.endswith("Z") for slot in slots)


@pytest.mark.parametrize(
    "date, duration",
    [
        ("2026-12-07", 20),
        ("2026-12-07", "abc"),
        ("2026-13-01", 30),
        ("9999-12-31", 30),
        ("0001-01-01", 30),
    ],
)
def test_bad_availability_request_422(api, doctor_id, date, duration):
    assert availability(api, doctor_id, date, duration).status_code == 422


@pytest.mark.parametrize("doctor_id, status", [(999, 404), (HUGE, 422), (0, 422)])
def test_unknown_doctor(api, doctor_id, status):
    assert api.patch(f"/doctors/{doctor_id}", json={"name": "X"}).status_code == status
    assert api.get(f"/doctors/{doctor_id}/working-hours").status_code == status
    assert put_hours(api, doctor_id, MON_9_TO_12).status_code == status
    assert availability(api, doctor_id).status_code == status


def test_doctor_contact_details(api):
    body = {"name": "Dr C", "specialty": "GP", "email": " c@clinic.test ", "phone": "0491 570 110"}
    doctor = api.post("/doctors", json=body).json()

    assert (doctor["email"], doctor["phone"]) == ("c@clinic.test", "0491 570 110")
    cleared = api.patch(f"/doctors/{doctor['id']}", json={"email": None, "phone": None}).json()
    assert (cleared["email"], cleared["phone"]) == (None, None)
    assert api.post("/doctors", json={**body, "email": "not-an-email"}).status_code == 422

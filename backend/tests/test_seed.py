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


# Reset


@pytest.fixture
def run(db, monkeypatch):
    """Run the command against the test database."""

    def run(*args, app_env="dev"):
        monkeypatch.setattr(seed, "SessionLocal", lambda: db)
        monkeypatch.setattr(seed, "engine", db.get_bind())
        monkeypatch.setattr(seed.settings, "app_env", app_env)
        seed.main(list(args))

    return run


@pytest.fixture
def extra_patient(db):
    seed.seed(db, NOW)
    db.add(Patient(full_name="Typed By Reviewer", phone="1", date_of_birth=date(1990, 1, 1)))
    db.commit()


def reviewer_data_exists(db):
    return db.scalar(select(Patient).where(Patient.full_name == "Typed By Reviewer")) is not None


def test_reset_replaces_everything(db, run, extra_patient, capsys):
    run("--reset")

    assert not reviewer_data_exists(db)
    assert (count(db, User), count(db, Doctor), count(db, Patient)) == (1, 4, 10)
    assert count(db, Appointment) == 48
    assert "Deleted all data" in capsys.readouterr().out


def test_without_reset_nothing_is_deleted(db, run, extra_patient, capsys):
    run()

    assert reviewer_data_exists(db)
    assert "already seeded" in capsys.readouterr().out


def test_reset_works_on_an_empty_database(db, run):
    run("--reset")

    assert count(db, Doctor) == 4


@pytest.mark.parametrize("args", [["--reset"], ["--yes"]])
def test_refused_commands_delete_nothing(db, run, extra_patient, args):
    with pytest.raises(SystemExit) as error:
        run(*args, app_env="prod")

    assert error.value.code != 0
    assert reviewer_data_exists(db)


def test_shortened_flag_is_refused(db, run, extra_patient):
    with pytest.raises(SystemExit):
        run("--res")

    assert reviewer_data_exists(db)


def test_prod_reset_with_yes(db, run, extra_patient):
    run("--reset", "--yes", app_env="prod")

    assert not reviewer_data_exists(db)


def test_prod_seed_without_reset_is_allowed(db, run):
    run(app_env="prod")

    assert count(db, Doctor) == 4


def test_doctors_have_invented_contact_details(db):
    seed.seed(db, NOW)

    contacts = {d.name: (d.email, d.phone) for d in db.scalars(select(Doctor))}
    assert contacts["Dr Perera"] == ("perera@clinic.test", "0491 572 549")
    assert contacts["Dr Rossi"][0] is None  # shows the SMS fallback
    assert all(phone.startswith("0491 57") for _, phone in contacts.values())


def test_reset_also_deletes_messages(db, run):
    from app.models import Message

    seed.seed(db, NOW)
    appointment = db.scalar(select(Appointment))
    db.add(Message(event="booked", recipient_type="patient", recipient_name="P", body="x",
                   status="demo", appointment_id=appointment.id))
    db.commit()

    run("--reset")

    assert count(db, Message) == 0
    assert count(db, Appointment) == 48


def test_delete_all_handles_messages(db):
    from app.models import Message

    seed.seed(db, NOW)
    appointment = db.scalar(select(Appointment))
    db.add(Message(event="booked", recipient_type="patient", recipient_name="P", body="x",
                   status="demo", appointment_id=appointment.id))
    db.commit()

    seed.delete_all(db)

    assert count(db, Message) == count(db, Appointment) == 0

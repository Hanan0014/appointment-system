"""Fill the database with synthetic demo data.

python seed.py          add the data if it is missing
python seed.py --reset  delete EVERYTHING in the database, then add fresh data
"""

import argparse

from datetime import date, datetime, time, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.clock import local_to_utc, utc_now, utc_to_local
from app.config import settings
from app.db import Base, SessionLocal, engine
from app.models import Appointment, Doctor, Message, Patient, User, WorkingHours
from app.security import hash_password
from app.services.booking import book, free_slots

DEMO_EMAIL = "reception@clinic.test"
DEMO_PASSWORD = "demo1234"
WORKING_DAYS = 15
PER_DAY = 3
WEEKDAYS = range(5)  # Monday to Friday

# Name, specialty, working blocks, email, phone. Dr Perera has a split shift. Dr Rossi has
# no email, to show messages sent by SMS instead. Phones are from the range reserved for fiction.
DOCTORS = [
    (
        "Dr Perera", "Cardiology", [(time(9), time(12)), (time(13), time(17))],
        "perera@clinic.test", "0491 572 549",
    ),
    ("Dr Wilson", "GP", [(time(9), time(17))], "wilson@clinic.test", "0491 572 665"),
    ("Dr Chen", "Dermatology", [(time(9), time(15))], "chen@clinic.test", "0491 572 983"),
    ("Dr Rossi", "Orthopaedics", [(time(10), time(17))], None, "0491 573 087"),
]

# Invented people. The numbers are from the range reserved for fiction in Australia.
PATIENTS = [
    ("Nimal Silva", "0491 570 006", date(1985, 3, 14)),
    ("Amara Jones", "0491 570 156", date(1992, 7, 2)),
    ("Ben Carter", "0491 570 157", date(1970, 11, 23)),
    ("Chloe Nguyen", "0491 570 158", date(2001, 1, 9)),
    ("David Kaur", "0491 570 159", date(1964, 5, 30)),
    ("Elena Petrov", "0491 570 110", date(1988, 9, 17)),
    ("Farid Hassan", "0491 570 313", date(1979, 12, 5)),
    ("Grace Murphy", "0491 570 737", date(1955, 2, 28)),
    ("Hiro Tanaka", "0491 571 266", date(1996, 8, 21)),
    ("Isla Brown", "0491 571 491", date(2015, 4, 11)),
]

REASONS = ["Follow-up", "New patient consultation", "Test results"]


def seed(db: Session, now: datetime) -> bool:
    """Add the demo data. Return False, changing nothing, if it is already there."""
    if db.scalar(select(User).where(User.email == DEMO_EMAIL)):
        return False

    db.add(User(email=DEMO_EMAIL, password_hash=hash_password(DEMO_PASSWORD), name="Reception"))
    doctors = [
        Doctor(name=name, specialty=specialty, email=email, phone=phone)
        for name, specialty, _, email, phone in DOCTORS
    ]
    patients = [Patient(full_name=n, phone=p, date_of_birth=born) for n, p, born in PATIENTS]
    db.add_all(doctors + patients)
    db.flush()  # gives the doctors their ids
    for doctor, (_, _, blocks, _, _) in zip(doctors, DOCTORS):
        for weekday in WEEKDAYS:
            for start, end in blocks:
                db.add(
                    WorkingHours(
                        doctor_id=doctor.id, weekday=weekday, start_time=start, end_time=end
                    )
                )
    _add_past_appointments(db, doctors, patients, now)
    db.commit()
    _book_upcoming(db, doctors, patients, now)
    return True


def _add_past_appointments(db, doctors, patients, now: datetime) -> None:
    """Add yesterday's bookings directly, because book() rightly refuses past times."""
    day = utc_to_local(now).date() - timedelta(days=1)
    while day.weekday() not in WEEKDAYS:
        day -= timedelta(days=1)
    start = local_to_utc(day, time(10))
    for number in range(PER_DAY):
        db.add(
            Appointment(
                doctor_id=doctors[number].id,
                patient_id=patients[number].id,
                start_at=start,
                end_at=start + timedelta(minutes=30),
                reason=REASONS[number],
            )
        )


def _book_upcoming(db, doctors, patients, now: datetime) -> None:
    """Book through the real rules, so the demo data cannot break them."""
    day = utc_to_local(now).date()
    days_filled = 0
    booked = 0
    while days_filled < WORKING_DAYS:
        # Near closing time today may be nearly full, so use it only if all 3 fit.
        choices = [
            (doctors[(booked + n) % len(doctors)], patients[(booked + n) % len(patients)])
            for n in range(PER_DAY)
        ]
        slots = [free_slots(db, doctor.id, day, 30, now=now) for doctor, _ in choices]
        if all(slots):
            for n, (doctor, patient) in enumerate(choices):
                start = slots[n][len(slots[n]) * n // PER_DAY]  # spread over the day
                book(db, doctor.id, patient.id, start, 30, REASONS[n], now=now)
            booked += PER_DAY
            days_filled += 1
        day += timedelta(days=1)


def delete_all(db: Session) -> None:
    # Children first, because foreign keys block deleting a parent that is in use.
    for model in (Message, Appointment, WorkingHours, Patient, Doctor, User):
        db.execute(delete(model))
    db.commit()


def main(args: list[str] | None = None) -> None:
    # allow_abbrev=False so a shortened flag can never trigger a delete.
    parser = argparse.ArgumentParser(description="Add demo data", allow_abbrev=False)
    parser.add_argument("--reset", action="store_true", help="delete ALL data first")
    parser.add_argument("--yes", action="store_true", help="confirm a reset in prod")
    options = parser.parse_args(args)
    if options.yes and not options.reset:
        parser.error("--yes only makes sense with --reset")
    if options.reset and settings.app_env == "prod" and not options.yes:
        parser.error("This deletes ALL production data. Add --yes to confirm.")

    if options.reset:
        # Dropping and recreating also adds columns that were added to the models.
        Base.metadata.drop_all(engine)
        print("Deleted all data.")
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        added = seed(db, utc_now())
    print(f"Seeded. Log in with {DEMO_EMAIL} / {DEMO_PASSWORD}" if added else "already seeded")


if __name__ == "__main__":
    main()

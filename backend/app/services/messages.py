"""Messages to patients and doctors when appointments change, and welcomes for new people.

Each message is saved as a record. Sending through a real SMS or email service would be
one more step here; the demo stops at the record, because all contact details are invented.
"""

import logging
from collections.abc import Callable
from datetime import datetime

from sqlalchemy.orm import Session

from app.clock import utc_to_local
from app.models import Appointment, Doctor, Message, Patient

logger = logging.getLogger(__name__)

DEMO = "demo"  # recorded, not sent
NO_CONTACT = "no_contact"  # the doctor has no email or phone


# Wording. Times are written out in Melbourne time, like the rest of the app.


def when(start: datetime) -> str:
    """Naive UTC to "Friday 11 December 2026 at 9:15 am"."""
    local = utc_to_local(start)
    clock = f"{local.hour % 12 or 12}:{local.minute:02} {'am' if local.hour < 12 else 'pm'}"
    return f"{local:%A} {local.day} {local:%B %Y} at {clock}"


def first_name(full_name: str) -> str:
    return full_name.split()[0] if full_name.split() else full_name


def booked_text(
    patient: str, doctor: str, specialty: str, start: datetime, minutes: int, reason: str
) -> tuple[str, str]:
    """Return the patient's text and the doctor's text."""
    return (
        f"Hi {first_name(patient)}, your appointment with {doctor} ({specialty}) is booked for "
        f"{when(start)}, Melbourne time, for {minutes} minutes. "
        "Please arrive 10 minutes early. To change or cancel, please call reception.",
        f"New appointment: {patient} on {when(start)}, {minutes} minutes. Description: {reason}.",
    )


def rescheduled_text(patient: str, doctor: str, old: datetime, new: datetime) -> tuple[str, str]:
    return (
        f"Hi {first_name(patient)}, your appointment with {doctor} has moved from {when(old)} "
        f"to {when(new)}, Melbourne time. Please call reception if the new time does not suit.",
        f"Appointment moved: {patient}, from {when(old)} to {when(new)}.",
    )


def cancelled_text(patient: str, doctor: str, start: datetime) -> tuple[str, str]:
    return (
        f"Hi {first_name(patient)}, your appointment with {doctor} on {when(start)} "
        "has been cancelled. Please call reception to book a new time.",
        f"Appointment cancelled: {patient} on {when(start)}.",
    )


def welcome_patient_text(name: str) -> str:
    return (
        f"Welcome to the clinic, {first_name(name)}. Your details are now registered. "
        "To book, change or cancel an appointment, please call reception. "
        "You will get a message whenever an appointment is booked, moved or cancelled. "
        "For your first visit, please bring photo ID and arrive 10 minutes early."
    )


def welcome_doctor_text(name: str) -> str:
    return (
        f"Welcome to the clinic, {name}. Reception will set up your working hours. "
        "You will get a message whenever one of your appointments is booked, moved or cancelled. "
        "To change your hours or an appointment, please contact reception."
    )


# Recording


def _patient_message(patient: Patient, event: str, body: str, **links) -> Message:
    return Message(
        event=event, recipient_type="patient", recipient_name=patient.full_name,
        channel="sms", address=patient.phone, body=body, status=DEMO,
        patient_id=patient.id, **links,
    )


def _doctor_message(doctor: Doctor, event: str, body: str, **links) -> Message:
    if doctor.email:
        channel, address = "email", doctor.email
    elif doctor.phone:
        channel, address = "sms", doctor.phone
    else:
        channel = address = None
    return Message(
        event=event, recipient_type="doctor", recipient_name=doctor.name,
        channel=channel, address=address, body=body,
        status=DEMO if address else NO_CONTACT, doctor_id=doctor.id, **links,
    )


def _about(db: Session, appointment: Appointment, event: str, texts: tuple[str, str], user_id: int | None):
    patient = db.get(Patient, appointment.patient_id)
    doctor = db.get(Doctor, appointment.doctor_id)
    links = {"appointment_id": appointment.id, "created_by": user_id}
    to_patient, to_doctor = texts
    # The doctor's first, so the newest-first outbox shows the patient's on top.
    db.add(_doctor_message(doctor, event, to_doctor, patient_id=patient.id, **links))
    db.flush()
    db.add(_patient_message(patient, event, to_patient, doctor_id=doctor.id, **links))
    db.commit()


def send_booked(db: Session, appointment: Appointment, user_id: int | None) -> None:
    doctor = db.get(Doctor, appointment.doctor_id)
    patient = db.get(Patient, appointment.patient_id)
    minutes = int((appointment.end_at - appointment.start_at).total_seconds() // 60)
    texts = booked_text(
        patient.full_name, doctor.name, doctor.specialty, appointment.start_at, minutes,
        appointment.reason,
    )
    _about(db, appointment, "booked", texts, user_id)


def send_rescheduled(
    db: Session, appointment: Appointment, old_start: datetime, user_id: int | None
) -> None:
    doctor = db.get(Doctor, appointment.doctor_id)
    patient = db.get(Patient, appointment.patient_id)
    texts = rescheduled_text(patient.full_name, doctor.name, old_start, appointment.start_at)
    _about(db, appointment, "rescheduled", texts, user_id)


def send_cancelled(db: Session, appointment: Appointment, user_id: int | None) -> None:
    doctor = db.get(Doctor, appointment.doctor_id)
    patient = db.get(Patient, appointment.patient_id)
    texts = cancelled_text(patient.full_name, doctor.name, appointment.start_at)
    _about(db, appointment, "cancelled", texts, user_id)


def welcome_patient(db: Session, patient: Patient, user_id: int | None) -> None:
    db.add(_patient_message(patient, "welcome", welcome_patient_text(patient.full_name), created_by=user_id))
    db.commit()


def welcome_doctor(db: Session, doctor: Doctor, user_id: int | None) -> None:
    db.add(_doctor_message(doctor, "welcome", welcome_doctor_text(doctor.name), created_by=user_id))
    db.commit()


def safely(send: Callable[..., None], db: Session, *args) -> None:
    """Record messages without ever undoing the change they describe.

    The booking is already saved. If the messages fail, log it and carry on.
    """
    try:
        send(db, *args)
    except Exception:
        db.rollback()
        logger.exception("Could not record messages")

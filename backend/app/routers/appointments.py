from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import Select, select
from sqlalchemy.orm import Session, aliased

from app.clock import day_bounds_utc, get_now
from app.db import get_db
from app.models import Appointment, Doctor, Patient, User
from app.schemas import AppointmentCreate, AppointmentMove, AppointmentOut, ClinicDate, Id
from app.security import get_current_user
from app.services import booking, messages

# The same users table is joined twice, so each join needs its own name.
BookedBy = aliased(User)
ChangedBy = aliased(User)

router = APIRouter(
    prefix="/appointments", tags=["appointments"], dependencies=[Depends(get_current_user)]
)


def _with_names() -> Select:
    """Select appointments together with the doctor and patient names."""
    return (
        select(
            Appointment.id,
            Appointment.doctor_id,
            Doctor.name.label("doctor_name"),
            Appointment.patient_id,
            Patient.full_name.label("patient_name"),
            Appointment.start_at,
            Appointment.end_at,
            Appointment.reason,
            Appointment.status,
            BookedBy.name.label("booked_by"),
            ChangedBy.name.label("changed_by"),
        )
        .join(Doctor, Doctor.id == Appointment.doctor_id)
        .join(Patient, Patient.id == Appointment.patient_id)
        .outerjoin(BookedBy, BookedBy.id == Appointment.created_by)
        .outerjoin(ChangedBy, ChangedBy.id == Appointment.updated_by)
    )


def _to_out(db: Session, appointment: Appointment) -> AppointmentOut:
    row = db.execute(_with_names().where(Appointment.id == appointment.id)).one()
    return AppointmentOut(**row._mapping)


@router.get("")
def list_appointments(
    date: ClinicDate, doctor_id: Id | None = None, db: Session = Depends(get_db)
) -> list[AppointmentOut]:
    start, end = day_bounds_utc(date)
    query = _with_names().where(Appointment.start_at >= start, Appointment.start_at < end)
    if doctor_id is not None:
        query = query.where(Appointment.doctor_id == doctor_id)
    rows = db.execute(query.order_by(Appointment.start_at, Appointment.id))
    return [AppointmentOut(**row._mapping) for row in rows]


@router.post("", status_code=201)
def book_appointment(
    body: AppointmentCreate,
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
    user: User = Depends(get_current_user),
) -> AppointmentOut:
    appointment = booking.book(db, **body.model_dump(), now=now, user_id=user.id)
    messages.safely(messages.send_booked, db, appointment, user.id)
    return _to_out(db, appointment)


@router.patch("/{appointment_id}")
def reschedule_appointment(
    appointment_id: Id,
    body: AppointmentMove,
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
    user: User = Depends(get_current_user),
) -> AppointmentOut:
    before = db.get(Appointment, appointment_id)
    old_start = before.start_at if before else None  # read now, because rescheduling changes it
    appointment = booking.reschedule(
        db, appointment_id, **body.model_dump(), now=now, user_id=user.id
    )
    messages.safely(messages.send_rescheduled, db, appointment, old_start, user.id)
    return _to_out(db, appointment)


@router.post("/{appointment_id}/cancel")
def cancel_appointment(
    appointment_id: Id, db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> AppointmentOut:
    appointment = booking.cancel(db, appointment_id, user_id=user.id)
    messages.safely(messages.send_cancelled, db, appointment, user.id)
    return _to_out(db, appointment)


@router.post("/{appointment_id}/complete")
def complete_appointment(
    appointment_id: Id,
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
    user: User = Depends(get_current_user),
) -> AppointmentOut:
    return _to_out(db, booking.complete(db, appointment_id, now=now, user_id=user.id))

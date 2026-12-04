from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.clock import get_now
from app.db import get_db
from app.models import Doctor, User, WorkingHours
from app.schemas import (
    Availability,
    ClinicDate,
    DoctorCreate,
    DoctorOut,
    DoctorUpdate,
    Duration,
    HoursBlock,
    Id,
    WeeklyHours,
)
from app.security import get_current_user
from app.services import messages
from app.services.booking import NotFoundError, free_slots

router = APIRouter(
    prefix="/doctors", tags=["doctors"], dependencies=[Depends(get_current_user)]
)


def _get_doctor(db: Session, doctor_id: int) -> Doctor:
    doctor = db.get(Doctor, doctor_id)
    if doctor is None:
        raise NotFoundError("Doctor not found.")
    return doctor


@router.get("", response_model=list[DoctorOut])
def list_doctors(db: Session = Depends(get_db)):
    return db.scalars(select(Doctor).order_by(Doctor.name, Doctor.id)).all()


@router.post("", response_model=DoctorOut, status_code=201)
def create_doctor(
    body: DoctorCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    doctor = Doctor(**body.model_dump())
    db.add(doctor)
    db.commit()
    messages.safely(messages.welcome_doctor, db, doctor, user.id)
    db.refresh(doctor)
    return doctor


@router.patch("/{doctor_id}", response_model=DoctorOut)
def update_doctor(doctor_id: Id, body: DoctorUpdate, db: Session = Depends(get_db)):
    doctor = _get_doctor(db, doctor_id)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(doctor, field, value)
    db.commit()
    return doctor


@router.get("/{doctor_id}/working-hours", response_model=list[HoursBlock])
def get_working_hours(doctor_id: Id, db: Session = Depends(get_db)):
    _get_doctor(db, doctor_id)
    return db.scalars(
        select(WorkingHours)
        .where(WorkingHours.doctor_id == doctor_id)
        .order_by(WorkingHours.weekday, WorkingHours.start_time)
    ).all()


@router.put("/{doctor_id}/working-hours", response_model=list[HoursBlock])
def replace_working_hours(doctor_id: Id, body: WeeklyHours, db: Session = Depends(get_db)):
    _get_doctor(db, doctor_id)
    db.execute(delete(WorkingHours).where(WorkingHours.doctor_id == doctor_id))
    for block in body:
        db.add(WorkingHours(doctor_id=doctor_id, **block.model_dump()))
    db.commit()
    return body


@router.get("/{doctor_id}/availability")
def availability(
    doctor_id: Id,
    date: ClinicDate,
    duration: Duration,
    exclude_appointment_id: Id | None = None,
    db: Session = Depends(get_db),
    now: datetime = Depends(get_now),
) -> Availability:
    slots = free_slots(
        db, doctor_id, date, duration, now=now, exclude_id=exclude_appointment_id
    )
    return Availability(slots=slots)

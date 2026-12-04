from datetime import date, datetime, time

from sqlalchemy import CheckConstraint, ForeignKey, Index, text
from sqlalchemy.orm import Mapped, mapped_column

from app.clock import utc_now
from app.db import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    name: Mapped[str]


class Doctor(Base):
    __tablename__ = "doctors"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    specialty: Mapped[str]
    active: Mapped[bool] = mapped_column(default=True)
    # Where messages go. Email is used first, then phone for SMS.
    email: Mapped[str | None]
    phone: Mapped[str | None]


class WorkingHours(Base):
    """One block of clinic-local time. A split shift is two rows."""

    __tablename__ = "working_hours"

    id: Mapped[int] = mapped_column(primary_key=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"), index=True)
    weekday: Mapped[int]  # 0 is Monday
    start_time: Mapped[time]
    end_time: Mapped[time]


class Patient(Base):
    __tablename__ = "patients"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str]
    phone: Mapped[str]
    date_of_birth: Mapped[date]
    email: Mapped[str | None]


class Appointment(Base):
    """All datetimes are naive UTC."""

    __tablename__ = "appointments"
    __table_args__ = (
        CheckConstraint(
            "status IN ('booked', 'cancelled', 'completed')", name="ck_appointment_status"
        ),
        Index("ix_appointments_doctor_start", "doctor_id", "start_at"),
        # A partial index: cancelled rows are left out, so their slot can be reused.
        Index(
            "uq_active_doctor_start",
            "doctor_id",
            "start_at",
            unique=True,
            sqlite_where=text("status != 'cancelled'"),
            postgresql_where=text("status != 'cancelled'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    doctor_id: Mapped[int] = mapped_column(ForeignKey("doctors.id"))
    patient_id: Mapped[int] = mapped_column(ForeignKey("patients.id"), index=True)
    start_at: Mapped[datetime]
    end_at: Mapped[datetime]
    reason: Mapped[str]
    status: Mapped[str] = mapped_column(default="booked")
    # Who booked it and who changed it last. Empty for demo data made by seed.py.
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    updated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(default=utc_now, onupdate=utc_now)


class Message(Base):
    """A message to a patient or doctor, kept as a record of what was sent.

    In this demo nothing leaves the server: status is "demo", or "no_contact" when a doctor
    has no email or phone. A real SMS or email service would send each one and set "sent".
    """

    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(default=utc_now)
    event: Mapped[str]  # booked, rescheduled, cancelled or welcome
    recipient_type: Mapped[str]  # patient or doctor
    recipient_name: Mapped[str]
    channel: Mapped[str | None]  # sms or email
    address: Mapped[str | None]  # the phone number or email address
    body: Mapped[str]
    status: Mapped[str]
    appointment_id: Mapped[int | None] = mapped_column(ForeignKey("appointments.id"), index=True)
    patient_id: Mapped[int | None] = mapped_column(ForeignKey("patients.id"))
    doctor_id: Mapped[int | None] = mapped_column(ForeignKey("doctors.id"))
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))

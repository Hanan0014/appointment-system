from fastapi import APIRouter, Depends
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Patient, User
from app.schemas import Id, PatientCreate, PatientOut, PatientUpdate, SearchText
from app.security import get_current_user
from app.services import messages
from app.services.booking import NotFoundError

MAX_RESULTS = 20

router = APIRouter(
    prefix="/patients", tags=["patients"], dependencies=[Depends(get_current_user)]
)


@router.get("", response_model=list[PatientOut])
def search_patients(q: SearchText = "", db: Session = Depends(get_db)):
    # autoescape makes % and _ ordinary characters instead of wildcards.
    name_matches = Patient.full_name.icontains(q, autoescape=True)
    # Compare phones without spaces, so "0400000" finds "0400 000 001".
    phone = func.replace(Patient.phone, " ", "")
    phone_matches = phone.icontains(q.replace(" ", ""), autoescape=True)
    return db.scalars(
        select(Patient)
        .where(or_(name_matches, phone_matches))
        .order_by(Patient.full_name, Patient.id)
        .limit(MAX_RESULTS)
    ).all()


@router.post("", response_model=PatientOut, status_code=201)
def create_patient(
    body: PatientCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    patient = Patient(**body.model_dump())
    db.add(patient)
    db.commit()
    messages.safely(messages.welcome_patient, db, patient, user.id)
    db.refresh(patient)
    return patient


@router.patch("/{patient_id}", response_model=PatientOut)
def update_patient(patient_id: Id, body: PatientUpdate, db: Session = Depends(get_db)):
    patient = db.get(Patient, patient_id)
    if patient is None:
        raise NotFoundError("Patient not found.")
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(patient, field, value)
    db.commit()
    return patient

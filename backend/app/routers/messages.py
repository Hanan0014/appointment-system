from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Message, User
from app.schemas import Id, MessageOut
from app.security import get_current_user

MOST = 100

router = APIRouter(prefix="/messages", tags=["messages"], dependencies=[Depends(get_current_user)])


@router.get("")
def list_messages(
    recipient: Literal["patient", "doctor"] | None = None,
    appointment_id: Id | None = None,
    db: Session = Depends(get_db),
) -> list[MessageOut]:
    """The newest messages first."""
    query = select(Message, User.name).outerjoin(User, User.id == Message.created_by)
    if recipient:
        query = query.where(Message.recipient_type == recipient)
    if appointment_id is not None:
        query = query.where(Message.appointment_id == appointment_id)
    rows = db.execute(query.order_by(Message.id.desc()).limit(MOST))
    return [
        MessageOut.model_validate(message, from_attributes=True).model_copy(update={"sent_by": name})
        for message, name in rows
    ]

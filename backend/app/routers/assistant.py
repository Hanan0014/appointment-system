from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AfterValidator, BaseModel, StringConstraints
from sqlalchemy.orm import Session

from app.ai.assistant import AssistantResult, parse_request
from app.ai.intent import LLMProvider
from app.ai.providers import get_provider
from app.clock import get_now
from app.db import get_db
from app.limits import limit_assistant
from app.schemas import no_null_characters
from app.security import get_current_user

router = APIRouter(
    prefix="/assistant", tags=["assistant"], dependencies=[Depends(get_current_user)]
)


class ParseRequest(BaseModel):
    text: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=500),
        AfterValidator(no_null_characters),
    ]


@router.get("/status")
def status(provider: LLMProvider | None = Depends(get_provider)) -> dict[str, bool]:
    return {"enabled": provider is not None}


@router.post("/parse", dependencies=[Depends(limit_assistant)])
def parse(
    body: ParseRequest,
    db: Session = Depends(get_db),
    provider: LLMProvider | None = Depends(get_provider),
    now: datetime = Depends(get_now),
) -> AssistantResult:
    """Understand a request and find free slots. This never books anything."""
    if provider is None:
        raise HTTPException(503, "The assistant is not set up.")
    return parse_request(db, provider, body.text, now)


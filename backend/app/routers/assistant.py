from datetime import datetime
from typing import Annotated, Protocol

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import AfterValidator, BaseModel, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai.assistant import AssistantResult, parse_request
from app.ai.intent import LLMProvider, ProviderError
from app.ai.providers import get_provider, get_transcriber
from app.clock import get_now
from app.db import get_db
from app.limits import limit_assistant
from app.models import Doctor
from app.schemas import no_null_characters
from app.security import get_current_user

MAX_TEXT = 500  # the same limit as a typed request
MAX_AUDIO_BYTES = 2_000_000  # far more than 30 seconds of compressed speech


class Transcriber(Protocol):
    def transcribe(self, audio: bytes, content_type: str, hint: str) -> str: ...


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
def status(
    provider: LLMProvider | None = Depends(get_provider),
    transcriber: Transcriber | None = Depends(get_transcriber),
) -> dict[str, bool]:
    return {"enabled": provider is not None, "voice": transcriber is not None}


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


@router.post("/transcribe", dependencies=[Depends(limit_assistant)])
async def transcribe(
    audio: UploadFile,
    db: Session = Depends(get_db),
    transcriber: Transcriber | None = Depends(get_transcriber),
) -> dict[str, str]:
    """Turn a short recording into text. The receptionist checks it before searching."""
    if transcriber is None:
        raise HTTPException(503, "Voice input is not set up.")
    content_type = (audio.content_type or "").split(";")[0].strip()
    if not content_type.startswith("audio/"):
        raise HTTPException(422, "Please send an audio recording.")
    data = await audio.read(MAX_AUDIO_BYTES + 1)  # read one byte more, to notice a larger file
    if not data:
        raise HTTPException(422, "No audio was received.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(422, "The recording is too long. Please keep it under 30 seconds.")

    names = db.scalars(select(Doctor.name).where(Doctor.active).order_by(Doctor.name))
    hint = f"Doctors: {', '.join(names)}."
    try:
        # The call waits on the network, so run it on a thread, not the event loop.
        text = await run_in_threadpool(transcriber.transcribe, data, content_type, hint)
    except ProviderError:
        raise HTTPException(503, "Voice input is unavailable. Please type the request.") from None
    return {"text": text.strip()[:MAX_TEXT]}

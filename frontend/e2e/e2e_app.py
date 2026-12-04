"""The real backend with a fixed clock and a fake AI, for browser tests only."""

import json
from datetime import date, datetime, timedelta

from fastapi import Depends
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.ai.intent import BookingIntent, ProviderError
from app import limits
from app.ai.providers import get_provider, get_transcriber
from app.clock import get_now
from app.config import settings
from app.db import Base, engine, get_db
from app.main import app
from seed import delete_all, seed

# /e2e/reset deletes everything, so never run this against another database.
if not settings.database_url.endswith("/e2e.db"):
    raise RuntimeError("The browser tests must use their own e2e.db")

NOW = datetime(2026, 12, 7, 23)  # Tuesday 8 December 2026, 10:00 am in Melbourne


class FakeAI:
    def extract(self, text: str, today: date, doctors: list[dict]) -> str:
        ids = {doctor["name"]: doctor["id"] for doctor in doctors}
        friday = str(today + timedelta(days=3))
        saturday = str(today + timedelta(days=4))
        if "fail" in text:
            raise ProviderError("fake")
        if "junk" in text:
            return "not json"
        replies = {
            "no doctor": {"date_from": friday, "duration_min": 30},
            "no date": {"doctor_id": ids["Dr Wilson"], "duration_min": 30},
            "no duration": {
                "doctor_id": ids["Dr Wilson"], "date_from": friday, "patient_query": "Grace",
            },
            "weekend": {
                "doctor_id": ids["Dr Wilson"], "date_from": saturday, "duration_min": 30,
            },
        }
        normal = {
            "specialty": "Cardiology", "date_from": friday, "part_of_day": "morning",
            "duration_min": 30, "patient_query": "Grace", "reason": "Check up",
        }
        values = next((v for key, v in replies.items() if key in text), normal)
        return json.dumps({**dict.fromkeys(BookingIntent.model_fields), **values})


@event.listens_for(engine, "connect")
def skip_disk_sync(connection, _record) -> None:
    """Every test reseeds. Waiting for the disk each time made that slow and unreliable."""
    connection.execute("PRAGMA synchronous=OFF")


class FakeVoice:
    def transcribe(self, audio: bytes, content_type: str, hint: str) -> str:
        return "Dr Wilson on Friday, 30 minutes"


app.dependency_overrides[get_now] = lambda: NOW
app.dependency_overrides[get_provider] = lambda: FakeAI()
app.dependency_overrides[get_transcriber] = lambda: FakeVoice()


# Start from empty tables built from the current models, in case the models changed.
Base.metadata.drop_all(engine)
Base.metadata.create_all(engine)


@app.post("/e2e/reset")
def reset(db: Session = Depends(get_db)) -> None:
    delete_all(db)
    seed(db, NOW)
    limits.clear_all()

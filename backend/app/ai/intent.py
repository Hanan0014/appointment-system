from datetime import date
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict


class BookingIntent(BaseModel):
    """What the model understood. Every field must be present, but may be null."""

    model_config = ConfigDict(extra="forbid")

    doctor_id: int | None
    specialty: str | None
    date_from: date | None
    date_to: date | None
    part_of_day: Literal["morning", "afternoon", "any"] | None
    duration_min: int | None
    patient_query: str | None
    reason: str | None


class ProviderError(Exception):
    """The model could not be reached or gave no usable reply."""


class LLMProvider(Protocol):
    def extract(self, text: str, today: date, doctors: list[dict]) -> str:
        """Return the model's raw JSON. Raise ProviderError if there is none."""
        ...

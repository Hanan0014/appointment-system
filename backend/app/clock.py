"""The only module that knows the clinic's timezone."""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

CLINIC_TZ = ZoneInfo("Australia/Melbourne")


def local_to_utc(day: date, t: time) -> datetime:
    """Turn a clinic date and time into naive UTC."""
    local = datetime.combine(day, t, tzinfo=CLINIC_TZ)
    return local.astimezone(UTC).replace(tzinfo=None)


def utc_to_local(dt: datetime) -> datetime:
    """Turn naive UTC into an aware clinic time."""
    if dt.tzinfo is not None:
        raise ValueError("Expected a naive UTC datetime")
    return dt.replace(tzinfo=UTC).astimezone(CLINIC_TZ)


def day_bounds_utc(day: date) -> tuple[datetime, datetime]:
    """Return one clinic day as [start, end) in naive UTC."""
    next_day = day + timedelta(days=1)
    return local_to_utc(day, time.min), local_to_utc(next_day, time.min)


def utc_now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def get_now() -> datetime:
    """FastAPI dependency, so API tests can replace the current time."""
    return utc_now()

from datetime import UTC, date, datetime, time, timedelta

import pytest

from app.clock import CLINIC_TZ, day_bounds_utc, get_now, local_to_utc, utc_now, utc_to_local


@pytest.mark.parametrize(
    "day, expected",
    [
        (date(2026, 7, 6), datetime(2026, 7, 5, 23)),  # winter, UTC+10
        (date(2026, 12, 7), datetime(2026, 12, 6, 22)),  # summer, UTC+11
        (date(2027, 4, 4), datetime(2027, 4, 3, 23)),  # clocks go back at 3 am
        (date(2026, 10, 4), datetime(2026, 10, 3, 22)),  # clocks go forward at 2 am
    ],
)
def test_nine_am_melbourne(day, expected):
    result = local_to_utc(day, time(9))

    assert result == expected
    assert result.tzinfo is None


@pytest.mark.parametrize("day", [date(2026, 7, 6), date(2026, 12, 7), date(2027, 4, 4)])
def test_utc_to_local_reverses_local_to_utc(day):
    local = utc_to_local(local_to_utc(day, time(9)))

    assert (local.date(), local.time()) == (day, time(9))
    assert local.tzinfo == CLINIC_TZ


@pytest.mark.parametrize(
    "day, hours",
    [(date(2026, 12, 7), 24), (date(2027, 4, 4), 25), (date(2026, 10, 4), 23)],
)
def test_day_length(day, hours):
    start, end = day_bounds_utc(day)

    assert end - start == timedelta(hours=hours)
    assert utc_to_local(start).date() == day
    assert utc_to_local(end).date() == day + timedelta(days=1)


@pytest.mark.parametrize("clock", [utc_now, get_now])
def test_now_is_naive_utc(clock):
    now = clock()

    assert now.tzinfo is None
    assert abs(datetime.now(UTC).replace(tzinfo=None) - now) < timedelta(seconds=5)


def test_utc_to_local_rejects_aware_input():
    with pytest.raises(ValueError, match="naive UTC"):
        utc_to_local(datetime(2026, 12, 6, 22, tzinfo=UTC))

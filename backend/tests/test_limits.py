import pytest

from app.limits import RateLimiter


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


@pytest.fixture
def clock():
    return Clock()


def test_allows_up_to_the_limit_then_says_how_long_to_wait(clock):
    limiter = RateLimiter(3, 60, clock)

    for _ in range(3):
        assert limiter.wait_seconds("a") == 0
        limiter.record("a")

    assert limiter.wait_seconds("a") == 60
    clock.now += 45
    assert limiter.wait_seconds("a") == 15


def test_window_slides(clock):
    limiter = RateLimiter(2, 60, clock)
    limiter.record("a")
    clock.now += 30
    limiter.record("a")

    clock.now += 31  # the first one is now older than 60 seconds
    assert limiter.wait_seconds("a") == 0


def test_keys_are_separate(clock):
    limiter = RateLimiter(1, 60, clock)
    limiter.record("a")

    assert limiter.wait_seconds("b") == 0


def test_clear(clock):
    limiter = RateLimiter(1, 60, clock)
    limiter.record("a")
    limiter.record("b")

    limiter.clear("a")
    assert limiter.wait_seconds("a") == 0
    assert limiter.wait_seconds("b") == 60

    limiter.clear()
    assert limiter.wait_seconds("b") == 0


def test_old_keys_are_forgotten(clock):
    limiter = RateLimiter(1, 60, clock)
    for n in range(100):
        limiter.record(str(n))

    clock.now += 61
    limiter.record("new")

    assert len(limiter._hits) == 1

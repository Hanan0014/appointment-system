"""Limits on how often something can be done, kept in memory.

Memory is enough for one server. With several servers, each would keep its own counts,
and a shared store such as Redis would be needed.
"""

import math
import time
from collections import deque
from collections.abc import Callable
from threading import Lock

from fastapi import Depends, HTTPException

from app.models import User
from app.security import get_current_user


class RateLimiter:
    """At most `limit` events per key in any `window` seconds."""

    def __init__(self, limit: int, window: float, clock: Callable[[], float] = time.monotonic):
        self.limit = limit
        self.window = window
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = Lock()  # FastAPI runs requests on several threads

    def wait_seconds(self, key: str) -> int:
        """0 if allowed now, otherwise how many seconds until the oldest event expires."""
        with self._lock:
            hits = self._recent(key)
            if len(hits) < self.limit:
                return 0
            return math.ceil(hits[0] + self.window - self._clock())

    def record(self, key: str) -> None:
        with self._lock:
            self._forget_old_keys()
            self._hits.setdefault(key, deque()).append(self._clock())

    def clear(self, key: str | None = None) -> None:
        with self._lock:
            if key is None:
                self._hits.clear()
            else:
                self._hits.pop(key, None)

    def _recent(self, key: str) -> deque[float]:
        hits = self._hits.get(key, deque())
        while hits and hits[0] <= self._clock() - self.window:
            hits.popleft()
        return hits

    def _forget_old_keys(self) -> None:
        # Stops memory growing with every email or user ever seen.
        for key in [k for k in self._hits if not self._recent(k)]:
            del self._hits[key]


FIFTEEN_MINUTES = 15 * 60
DAY = 24 * 60 * 60

LOGIN_FAILURES = RateLimiter(5, FIFTEEN_MINUTES)  # per email and address
ASSISTANT_PER_USER = RateLimiter(10, 60)
ASSISTANT_DAILY = RateLimiter(100, DAY)  # the whole site shares one free daily quota


def clear_all() -> None:
    for limiter in (LOGIN_FAILURES, ASSISTANT_PER_USER, ASSISTANT_DAILY):
        limiter.clear()


def too_many(message: str, seconds: int) -> HTTPException:
    return HTTPException(429, message, headers={"Retry-After": str(seconds)})


def limit_assistant(user: User = Depends(get_current_user)) -> None:
    """FastAPI dependency: count one assistant request, or refuse it with 429."""
    if wait := ASSISTANT_DAILY.wait_seconds("site"):
        raise too_many("The assistant has reached today's limit. Please book with the form.", wait)
    if wait := ASSISTANT_PER_USER.wait_seconds(str(user.id)):
        raise too_many(f"Please wait {wait} seconds before asking the assistant again.", wait)
    ASSISTANT_DAILY.record("site")
    ASSISTANT_PER_USER.record(str(user.id))

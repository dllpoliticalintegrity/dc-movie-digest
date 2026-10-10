import httpx
import pytest
from postgrest.exceptions import APIError
from scripts.shared.supabase import execute, is_transient


class Query:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.calls = 0

    def execute(self):
        self.calls += 1
        out = self.outcomes.pop(0)
        if isinstance(out, BaseException):
            raise out
        return out


def gateway(status):
    # what postgrest raises for a non-JSON error body, e.g. Supabase's "Bad Gateway"
    return APIError({"message": "JSON could not be generated", "code": status, "hint": "", "details": "Bad Gateway"})


def test_retries_a_502_then_succeeds():
    q = Query([gateway(502), gateway(502), "ok"])
    waits = []
    assert execute(q, sleep=waits.append) == "ok"
    assert q.calls == 3
    assert 2 <= waits[0] < 3 and 4 <= waits[1] < 5   # 2 s, 4 s, plus jitter


def test_retries_dropped_connections():
    q = Query([httpx.ReadTimeout("slow"), httpx.ConnectError("reset"), "ok"])
    assert execute(q, sleep=lambda s: None) == "ok"
    assert q.calls == 3


def test_gives_up_after_the_last_attempt():
    q = Query([gateway(503)] * 4)
    with pytest.raises(APIError):
        execute(q, sleep=lambda s: None)
    assert q.calls == 4


def test_real_errors_are_not_retried():
    missing_column = APIError({"message": "column screenings.tmdb_poster does not exist", "code": "42703", "hint": None, "details": None})
    q = Query([missing_column])
    with pytest.raises(APIError):
        execute(q, sleep=lambda s: None)
    assert q.calls == 1
    assert not is_transient(ValueError("bad json"))
    assert not is_transient(APIError({"message": "x", "code": "PGRST202", "hint": None, "details": None}))
    assert is_transient(gateway(429)) and is_transient(gateway(504))

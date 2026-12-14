import requests
import pytest
from scripts.shared import http


class FakeResponse:
    def __init__(self, status=200, text="ok"):
        self.status_code = status
        self.text = text

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}", response=self)


def test_retries_a_503_then_a_broken_read_then_succeeds(monkeypatch):
    answers = [
        FakeResponse(503),
        requests.exceptions.ChunkedEncodingError("Connection broken: IncompleteRead(51180 bytes read, 204282 more expected)"),
        FakeResponse(200),
    ]
    calls = []

    def fake_get(url, **kw):
        calls.append(kw)
        a = answers.pop(0)
        if isinstance(a, Exception):
            raise a
        return a

    monkeypatch.setattr(http.requests, "get", fake_get)
    naps = []
    resp = http.get("https://www.loc.gov/events/", headers={"Accept": "application/json"}, sleep=naps.append)
    assert resp.status_code == 200
    assert len(calls) == 3
    assert calls[0]["headers"]["Accept"] == "application/json"
    assert calls[0]["headers"]["User-Agent"] == http.USER_AGENT
    assert len(naps) == 2 and 2 <= naps[0] < 3 and 4 <= naps[1] < 5


def test_gives_up_after_the_last_attempt(monkeypatch):
    monkeypatch.setattr(http.requests, "get", lambda url, **kw: (_ for _ in ()).throw(requests.ConnectionError("reset")))
    naps = []
    with pytest.raises(requests.ConnectionError):
        http.get("https://example.org/", attempts=3, sleep=naps.append)
    assert len(naps) == 2


def test_does_not_retry_a_client_error_or_a_block(monkeypatch):
    calls = []

    def fake_get(url, **kw):
        calls.append(url)
        return FakeResponse(403)

    monkeypatch.setattr(http.requests, "get", fake_get)
    with pytest.raises(requests.HTTPError):
        http.get("https://example.org/", sleep=lambda s: None)
    assert len(calls) == 1


def test_retries_a_cloudflare_525_from_the_origin(monkeypatch):
    answers = [FakeResponse(525), FakeResponse(200)]
    monkeypatch.setattr(http.requests, "get", lambda url, **kw: answers.pop(0))
    naps = []
    resp = http.get("https://www.loc.gov/events/", sleep=naps.append)
    assert resp.status_code == 200
    assert len(naps) == 1


def test_does_not_retry_a_cloudflare_526_bad_certificate(monkeypatch):
    calls = []

    def fake_get(url, **kw):
        calls.append(url)
        return FakeResponse(526)

    monkeypatch.setattr(http.requests, "get", fake_get)
    with pytest.raises(requests.HTTPError):
        http.get("https://example.org/", sleep=lambda s: None)
    assert len(calls) == 1

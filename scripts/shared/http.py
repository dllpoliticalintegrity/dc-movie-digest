from __future__ import annotations
import logging
import random
import time
from collections.abc import Callable
import requests

log = logging.getLogger(__name__)

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0 Safari/537.36 dc-movie-digest/1.0"
)
# Some ticketing hosts (Agile's Incapsula front) reject anything that is not a stock browser string.
BROWSER_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)
TIMEOUT = 45

# Answers worth a second try: the server is overloaded or restarting, not refusing us.
# 520-525 are Cloudflare's "origin unreachable" answers (loc.gov sits behind
# Cloudflare and answered 525 on 2026-11-25, 11-26 and 12-14); 526 (bad origin
# certificate) is left out because a retry won't change it.
TRANSIENT_STATUSES = {408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 525}
ATTEMPTS = 4


def is_transient(exc: BaseException) -> bool:
    """A failure that a retry may well fix: a dropped or broken connection, a timeout, a 5xx."""
    if isinstance(exc, requests.HTTPError):
        resp = exc.response
        return resp is not None and resp.status_code in TRANSIENT_STATUSES
    return isinstance(exc, (requests.ConnectionError, requests.Timeout, requests.exceptions.ChunkedEncodingError))


def get(url: str, *, attempts: int = ATTEMPTS, sleep: Callable[[float], None] = time.sleep, **kwargs) -> requests.Response:
    """
    GET with the site's User-Agent, raising for a non-2xx answer. Transient
    failures (connection reset, broken read, timeout, 429/5xx) are retried up
    to `attempts` times with 2, 4, 8 second pauses plus jitter; anything else
    is raised at once.
    """
    headers = {"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9"}
    headers.update(kwargs.pop("headers", {}) or {})
    timeout = kwargs.pop("timeout", TIMEOUT)
    for attempt in range(1, attempts + 1):
        try:
            resp = requests.get(url, headers=headers, timeout=timeout, **kwargs)
            resp.raise_for_status()
            return resp
        except Exception as e:  # noqa: BLE001 — decided by is_transient
            if attempt == attempts or not is_transient(e):
                raise
            delay = 2 ** attempt + random.uniform(0, 1)
            log.warning("http: %s failed (%s); retrying in %.0fs (%d/%d)", url, e, delay, attempt, attempts)
            sleep(delay)
    raise AssertionError("unreachable")


def warn_blocked(source_key: str, url: str, status: int) -> None:
    """Surface a bot block in the Actions summary without failing the matrix job."""
    msg = f"{source_key}: {url} returned {status} — blocked from this network, skipping this run"
    log.error(msg)
    print(f"::warning::{msg}", flush=True)

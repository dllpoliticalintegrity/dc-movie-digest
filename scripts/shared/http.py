from __future__ import annotations
import logging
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


def get(url: str, **kwargs) -> requests.Response:
    headers = {"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9"}
    headers.update(kwargs.pop("headers", {}) or {})
    resp = requests.get(url, headers=headers, timeout=kwargs.pop("timeout", TIMEOUT), **kwargs)
    resp.raise_for_status()
    return resp


def warn_blocked(source_key: str, url: str, status: int) -> None:
    """Surface a bot block in the Actions summary without failing the matrix job."""
    msg = f"{source_key}: {url} returned {status} — blocked from this network, skipping this run"
    log.error(msg)
    print(f"::warning::{msg}", flush=True)

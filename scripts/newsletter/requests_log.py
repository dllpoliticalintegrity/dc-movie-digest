"""
List the API requests Buttondown refused (status 4xx/5xx) over the last few
days, with what was asked and what Buttondown answered, so a failed signup
or send can be traced from the Actions log:

    python -m scripts.newsletter.requests_log            # last 14 days
    python -m scripts.newsletter.requests_log --days 3 --all   # every request, not only failures

Needs BUTTONDOWN_API_KEY. Subscriber addresses in request bodies are masked.
"""
from __future__ import annotations
import argparse
import json
import logging
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from typing import Any
import requests

log = logging.getLogger(__name__)
API = "https://api.buttondown.com/v1"

EMAIL_RE = re.compile(r"([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*(@[A-Za-z0-9.-]+)")


def mask_emails(text: str) -> str:
    """j…@example.com: enough to recognise an address, not enough to copy it."""
    return EMAIL_RE.sub(lambda m: f"{m.group(1)}…{m.group(2)}", text)


def _headers(api_key: str) -> dict[str, str]:
    return {"Authorization": f"Token {api_key}"}


# Buttondown answers this endpoint with the newest 100 matches and ignores
# `page` (checked with --probe), so the only way to see further back is to
# filter server-side: method, path and status_code are honoured.
WINDOW = 100


def list_requests(api_key: str, since: datetime, *, failed_only: bool = True, filters: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """
    The newest requests since `since` that match `filters` (server-side:
    method, path, status_code), at most 100, newest first; failures only
    unless `failed_only` is False. Reading the log is itself logged, so the
    unfiltered view fills with these reads quickly: filter.
    """
    params: dict[str, Any] = {"creation_date__gt": since.isoformat(), "ordering": "-creation_date", **(filters or {})}
    r = requests.get(f"{API}/api_requests", headers=_headers(api_key), params=params, timeout=30)
    r.raise_for_status()
    results = r.json().get("results", [])
    if len(results) >= WINDOW:
        log.warning("Buttondown returns at most %d requests; older matches are cut off, narrow the filters", WINDOW)
    return [item for item in results if not failed_only or int(item.get("status_code") or 0) >= 400]


def request_detail(api_key: str, request_id: str) -> dict[str, Any]:
    r = requests.get(f"{API}/api_requests/{request_id}", headers=_headers(api_key), timeout=30)
    r.raise_for_status()
    return r.json()


def _short(value: Any, limit: int) -> str:
    text = value if isinstance(value, str) else json.dumps(value)
    text = re.sub(r"\s+", " ", text or "").strip()
    return text if len(text) <= limit else text[: limit - 1] + "…"


def explain(detail: dict[str, Any]) -> str:
    """Buttondown's error code and detail, from the stored response body."""
    raw = detail.get("response_data")
    try:
        body = json.loads(raw) if isinstance(raw, str) else (raw or {})
    except json.JSONDecodeError:
        return _short(raw, 160)
    if isinstance(body, dict):
        bits = [body.get("code"), body.get("detail")]
        return " — ".join(str(b) for b in bits if b) or (_short(body, 160) if body else "")
    return _short(body, 160)


def format_rows(rows: list[dict[str, Any]], details: dict[str, dict[str, Any]]) -> str:
    """One line per request: when, status, method path, source/ip, what Buttondown said, what was sent."""
    lines = []
    for r in rows:
        d = details.get(r["id"], {})
        when = (r.get("creation_date") or "")[:19].replace("T", " ")
        who = f"{r.get('source') or '?'}@{r.get('ip_address') or '?'}"
        sent = mask_emails(_short(d.get("request_data") or "", 120))
        # the X-Buttondown-* headers say how the request asked to be treated (collision behaviour, firewall bypass)
        flags = ", ".join(f"{k}: {v}" for k, v in (d.get("headers") or {}).items() if k.lower().startswith("x-buttondown"))
        lines.append(f"{when}  {r.get('status_code')}  {r.get('method'):<6} {r.get('path'):<28} {who:<28} {mask_emails(explain(d))}"
                     + (f"\n{'':22}sent: {sent}" if sent else "") + (f"\n{'':22}with: {flags}" if flags else ""))
    return "\n".join(lines)


def probe(api_key: str, since: datetime) -> None:
    """Print what Buttondown returns for a few parameter combinations (to pin down its paging and filtering)."""
    combos = {
        "bare": {},
        "since": {"creation_date__gt": since.isoformat()},
        "since+page1": {"creation_date__gt": since.isoformat(), "page": 1},
        "since+page2": {"creation_date__gt": since.isoformat(), "page": 2},
        "since+ordering": {"creation_date__gt": since.isoformat(), "ordering": "-creation_date"},
        "since+ordering+page1": {"creation_date__gt": since.isoformat(), "ordering": "-creation_date", "page": 1},
        "since+filters": {"creation_date__gt": since.isoformat(), "method": "POST", "path": "/v1/subscribers"},
        "since+status": {"creation_date__gt": since.isoformat(), "status_code": 400},
        "page99": {"page": 99},
    }
    for name, params in combos.items():
        r = requests.get(f"{API}/api_requests", headers=_headers(api_key), params=params, timeout=30)
        try:
            data = r.json()
        except ValueError:
            data = {}
        results = data.get("results") or []
        dates = [x.get("creation_date", "")[:19] for x in results]
        kinds = sorted({f"{x.get('method')} {x.get('path')} {x.get('status_code')}" for x in results})[:4]
        print(f"{name:<22} HTTP {r.status_code}  count={data.get('count')}  results={len(results)}  next={data.get('next')!r}  newest={dates[:1]} oldest={dates[-1:]}  kinds={kinds}")


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--days", type=int, default=14)
    p.add_argument("--all", action="store_true", help="every request, not only failures")
    p.add_argument("--probe", action="store_true", help="print how Buttondown answers a few parameter combinations, then stop")
    p.add_argument("--filter", action="append", default=[], metavar="KEY=VALUE", help="server-side filter, e.g. method=POST path=/v1/subscribers status_code=400 (repeatable)")
    a = p.parse_args(argv)
    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if not api_key:
        print("BUTTONDOWN_API_KEY not set", file=sys.stderr)
        return 2
    since = datetime.now(timezone.utc) - timedelta(days=a.days)
    if a.probe:
        probe(api_key, since)
        return 0
    filters = dict(f.split("=", 1) for f in a.filter if "=" in f)
    rows = list_requests(api_key, since, failed_only=not a.all, filters=filters or None)
    details = {r["id"]: request_detail(api_key, r["id"]) for r in rows}
    kind = "requests" if a.all else "failed requests"
    print(f"{len(rows)} {kind} since {since.date()}\n")
    print(format_rows(rows, details))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

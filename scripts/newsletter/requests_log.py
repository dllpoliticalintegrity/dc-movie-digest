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


def list_requests(api_key: str, since: datetime, *, failed_only: bool = True) -> list[dict[str, Any]]:
    """Every request since `since`, newest first (failures only unless `failed_only` is False)."""
    out: list[dict[str, Any]] = []
    url: str | None = f"{API}/api_requests"
    params: dict[str, Any] | None = {"creation_date__gt": since.isoformat(), "ordering": "-creation_date", "limit": 100}
    while url:
        r = requests.get(url, headers=_headers(api_key), params=params, timeout=30)
        r.raise_for_status()
        data = r.json()
        for item in data.get("results", []):
            if not failed_only or int(item.get("status_code") or 0) >= 400:
                out.append(item)
        url = data.get("next")
        params = None   # `next` carries the query string
    return out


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


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--days", type=int, default=14)
    p.add_argument("--all", action="store_true", help="every request, not only failures")
    a = p.parse_args(argv)
    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if not api_key:
        print("BUTTONDOWN_API_KEY not set", file=sys.stderr)
        return 2
    since = datetime.now(timezone.utc) - timedelta(days=a.days)
    rows = list_requests(api_key, since, failed_only=not a.all)
    details = {r["id"]: request_detail(api_key, r["id"]) for r in rows}
    kind = "requests" if a.all else "failed requests"
    print(f"{len(rows)} {kind} since {since.date()}\n")
    print(format_rows(rows, details))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

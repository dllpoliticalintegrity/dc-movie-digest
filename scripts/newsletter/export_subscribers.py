"""
Export the newsletter's subscribers and per-issue engagement from Buttondown
to JSON files, for the subscriber database kept outside Buttondown:

    python -m scripts.newsletter.export_subscribers --out out

Writes out/subscribers.json (one record per subscriber: address, status,
dates, source, counts and rates Buttondown keeps) and out/issues.json (one
record per sent email with its analytics). Needs BUTTONDOWN_API_KEY. The
files hold personal data: keep them private (the workflow stores them as a
short-lived artifact of the private repository).
"""
from __future__ import annotations
import argparse
import json
import logging
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import requests

log = logging.getLogger(__name__)
API = "https://api.buttondown.com/v1"

SUBSCRIBER_FIELDS = (
    "id", "email_address", "type", "creation_date", "source", "referrer_url", "utm_source", "utm_medium", "utm_campaign",
    "tags", "delivered_count", "open_count", "clicked_count", "open_rate", "click_rate", "last_open_date", "last_click_date",
    "unsubscription_date", "unsubscription_reason", "bounce_date", "undeliverability_date", "country", "notes",
)


def _headers(api_key: str) -> dict[str, str]:
    return {"Authorization": f"Token {api_key}"}


def paged(api_key: str, path: str, params: dict[str, Any] | None = None, max_pages: int = 200) -> list[dict[str, Any]]:
    """Every result of a paginated list endpoint (Buttondown pages with ?page=N)."""
    out: list[dict[str, Any]] = []
    for page in range(1, max_pages + 1):
        r = requests.get(f"{API}/{path}", headers=_headers(api_key), params={**(params or {}), "page": page}, timeout=60)
        r.raise_for_status()
        data = r.json()
        results = data.get("results") or []
        out.extend(results)
        if not data.get("next") or not results:
            break
    return out


def subscriber_record(s: dict[str, Any]) -> dict[str, Any]:
    rec = {k: s.get(k) for k in SUBSCRIBER_FIELDS}
    rec["tags"] = list(rec.get("tags") or [])
    return rec


def issue_record(e: dict[str, Any], analytics: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": e.get("id"),
        "subject": e.get("subject"),
        "slug": e.get("slug"),
        "status": e.get("status"),
        "publish_date": e.get("publish_date"),
        "absolute_url": e.get("absolute_url"),
        **{k: analytics.get(k) for k in ("recipients", "deliveries", "opens", "clicks", "unsubscriptions", "complaints", "permanent_failures", "temporary_failures", "replies", "page_views_lifetime")},
    }


def export(api_key: str, out: Path) -> tuple[int, int]:
    out.mkdir(parents=True, exist_ok=True)
    subs = [subscriber_record(s) for s in paged(api_key, "subscribers")]
    emails = [e for e in paged(api_key, "emails") if e.get("status") in ("sent", "in_flight", "about_to_send")]
    issues = []
    for e in emails:
        r = requests.get(f"{API}/emails/{e['id']}/analytics", headers=_headers(api_key), timeout=60)
        issues.append(issue_record(e, r.json() if r.ok else {}))
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
    (out / "subscribers.json").write_text(json.dumps({"exported_at": stamp, "subscribers": subs}, indent=1))
    (out / "issues.json").write_text(json.dumps({"exported_at": stamp, "issues": issues}, indent=1))
    return len(subs), len(issues)


def summarize(subs: list[dict[str, Any]]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for s in subs:
        counts[s.get("type") or "unknown"] = counts.get(s.get("type") or "unknown", 0) + 1
    return dict(sorted(counts.items()))


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=Path("out"))
    a = p.parse_args(argv)
    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if not api_key:
        print("BUTTONDOWN_API_KEY not set", file=sys.stderr)
        return 2
    n_subs, n_issues = export(api_key, a.out)
    subs = json.loads((a.out / "subscribers.json").read_text())["subscribers"]
    # counts only in the log: no addresses
    print(f"{n_subs} subscribers ({', '.join(f'{v} {k}' for k, v in summarize(subs).items())}), {n_issues} sent issues → {a.out}/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

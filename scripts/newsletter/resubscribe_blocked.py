"""
Re-add the people Buttondown's firewall turned away. Reads the refused
POST /v1/subscribers requests from Buttondown's API request log, takes each
distinct address, and creates it again as an unactivated subscriber (so
Buttondown sends the confirmation email). An address the firewall still
refuses is retried with Buttondown's bypass header, which allows five an
hour; anything beyond that is listed for a later run.

    python -m scripts.newsletter.resubscribe_blocked --days 14 --dry-run
    python -m scripts.newsletter.resubscribe_blocked --days 14

Needs BUTTONDOWN_API_KEY. Addresses are masked in the output.
"""
from __future__ import annotations
import argparse
import json
import logging
import os
import sys
from datetime import datetime, timedelta, timezone
from typing import Any
import requests
from scripts.newsletter.requests_log import API, list_requests, mask_emails, request_detail

log = logging.getLogger(__name__)

BYPASS_PER_HOUR = 5
# reserved and throwaway domains: test probes, never people
SKIP_DOMAINS = ("example.com", "example.org", "example.net", ".test", ".invalid", ".localhost")


def blocked_attempts(api_key: str, since: datetime) -> list[dict[str, Any]]:
    """Distinct addresses whose POST /v1/subscribers was refused, oldest attempt's details, newest first by last try."""
    seen: dict[str, dict[str, Any]] = {}
    # only the refused subscriber creations, filtered by Buttondown (it returns at most the newest 100 matches)
    refused = list_requests(api_key, since, filters={"method": "POST", "path": "/v1/subscribers", "status_code": 400})
    posts = [r for r in refused if str(r.get("method", "")).upper() == "POST" and "/subscribers" in str(r.get("path", ""))]
    log.info("%d refused requests, %d of them subscriber creations", len(refused), len(posts))
    for r in posts:
        d = request_detail(api_key, r["id"])
        raw = d.get("request_data")
        try:
            sent = json.loads(raw) if isinstance(raw, str) else (raw or {})
        except json.JSONDecodeError:
            log.warning("request %s: unreadable body %s", r["id"], mask_emails(str(raw)[:80]))
            continue
        if not isinstance(sent, dict):
            log.warning("request %s: body is %s", r["id"], type(sent).__name__)
            continue
        email = str(sent.get("email_address") or "").strip().lower()
        if not email or "@" not in email:
            log.warning("request %s: no address in %s", r["id"], mask_emails(json.dumps(sent)[:120]))
            continue
        if email.endswith(SKIP_DOMAINS):
            continue
        entry = seen.setdefault(email, {"email": email, "ip": sent.get("ip_address"), "referrer": sent.get("referrer_url"), "attempts": 0, "last": r.get("creation_date")})
        entry["attempts"] += 1
    return sorted(seen.values(), key=lambda e: e["last"] or "", reverse=True)


def existing(api_key: str, email: str) -> str | None:
    """The subscriber's current type (regular, unactivated, unsubscribed, ...) if Buttondown has the address; None if not."""
    resp = requests.get(f"{API}/subscribers/{email}", headers={"Authorization": f"Token {api_key}"}, timeout=30)
    if resp.status_code == 404:
        return None
    resp.raise_for_status()
    return str(resp.json().get("type") or "")


def create(api_key: str, attempt: dict[str, Any], bypass: bool = False) -> tuple[str, str]:
    """('created' | 'exists' | 'blocked' | 'failed', detail)."""
    body: dict[str, Any] = {"email_address": attempt["email"], "type": "unactivated"}
    if attempt.get("ip"):
        body["ip_address"] = attempt["ip"]
    if attempt.get("referrer"):
        body["referrer_url"] = attempt["referrer"]
    headers = {"Authorization": f"Token {api_key}", "Content-Type": "application/json", "X-Buttondown-Collision-Behavior": "add"}
    if bypass:
        headers["X-Buttondown-Bypass-Firewall"] = "true"
    resp = requests.post(f"{API}/subscribers", json=body, headers=headers, timeout=30)
    try:
        data = resp.json()
    except ValueError:
        data = {}
    if resp.ok:
        return ("exists" if data.get("type") in ("regular", "premium") else "created"), f"type={data.get('type')}"
    code = str(data.get("code") or "")
    detail = str(data.get("detail") or resp.text[:200])
    if "blocked" in code or "firewall" in detail.lower():
        return "blocked", detail
    if "exist" in code or "already" in code:
        return "exists", detail
    return "failed", f"HTTP {resp.status_code} {code} {detail}".strip()


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--days", type=int, default=14)
    p.add_argument("--dry-run", action="store_true", help="list the addresses, create nothing")
    a = p.parse_args(argv)
    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if not api_key:
        print("BUTTONDOWN_API_KEY not set", file=sys.stderr)
        return 2
    since = datetime.now(timezone.utc) - timedelta(days=a.days)
    attempts = blocked_attempts(api_key, since)
    print(f"{len(attempts)} blocked address{'es' if len(attempts) != 1 else ''} since {since.date()}")
    for e in attempts:
        print(f"  {mask_emails(e['email']):<28} {e['attempts']} attempt{'s' if e['attempts'] != 1 else ''}, last {str(e['last'])[:16]}")
    if a.dry_run or not attempts:
        return 0

    bypass_used = 0
    tally: dict[str, list[str]] = {"created": [], "exists": [], "pending": [], "blocked": [], "failed": []}
    for e in attempts:
        # already on the list (confirmed, or waiting on their confirmation email): leave them be, no second email
        have = existing(api_key, e["email"])
        if have and have not in ("unsubscribed", "churned"):
            outcome, detail = ("pending" if have == "unactivated" else "exists"), f"type={have}"
            tally[outcome].append(e["email"])
            log.info("%s: %s — %s", outcome, mask_emails(e["email"]), detail)
            continue
        outcome, detail = create(api_key, e)
        if outcome == "blocked" and bypass_used < BYPASS_PER_HOUR:
            bypass_used += 1
            outcome, detail = create(api_key, e, bypass=True)
            detail = f"{detail} (via bypass)"
        tally[outcome].append(e["email"])
        log.info("%s: %s — %s", outcome, mask_emails(e["email"]), mask_emails(detail))

    print()
    print(f"created (confirmation email sent): {len(tally['created'])}")
    print(f"already subscribed: {len(tally['exists'])}")
    print(f"already added, confirmation email not yet clicked: {len(tally['pending'])}")
    if tally["blocked"]:
        print(f"::warning::still blocked by the firewall, run again in an hour: {', '.join(mask_emails(x) for x in tally['blocked'])}")
    if tally["failed"]:
        print(f"::error::failed: {', '.join(mask_emails(x) for x in tally['failed'])}")
    return 1 if tally["failed"] else 0


if __name__ == "__main__":
    raise SystemExit(main())

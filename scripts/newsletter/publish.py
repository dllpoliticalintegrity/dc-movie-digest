"""Build the issue and put it in Buttondown as a draft.

    python -m scripts.newsletter.publish                      # the coming weekend, Friday to Sunday
    python -m scripts.newsletter.publish --edition week       # the coming week, Monday to Sunday
    python -m scripts.newsletter.publish --edition digest     # the older ten-day issue, from tomorrow
    python -m scripts.newsletter.publish --start 2026-10-16 --out out --no-send   # files only
    python -m scripts.newsletter.publish --publish            # send it instead of drafting

The workflow sends the week edition on Sunday evening and the weekend edition
on Thursday evening.

Buttondown's API (POST https://api.buttondown.com/v1/emails, available on
every plan) takes the issue as Markdown. With BUTTONDOWN_API_KEY set the issue
is created as a draft, or sent at once with --publish. Without the key the
issue is only written to --out and the run says so.
"""
from __future__ import annotations
import argparse
import logging
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
import requests
import yaml
from scripts.newsletter.build import EDITIONS, ET, Issue, build_issue, render_email_html, render_html, render_markdown
from scripts.shared.supabase import execute, get_supabase_client
from scripts.shared.theaters import ROOT

log = logging.getLogger(__name__)
PAGE = 1000
BUTTONDOWN_API = "https://api.buttondown.com/v1"


def site_settings() -> dict[str, Any]:
    return yaml.safe_load((ROOT / "site.yaml").read_text()) or {}


# the weekday each edition starts on (Monday 0); the digest starts the day after the run
FIRST_WEEKDAY = {"week": 0, "weekend": 4}
SLUGS = {"week": "week-of", "weekend": "weekend-of", "digest": "week-of"}


def default_start(today: date | None = None, edition: str = "weekend") -> date:
    """The first day the issue covers: the next Friday for the weekend edition
    (tomorrow, on the Thursday run), the next Monday for the week edition
    (tomorrow, on the Sunday run), tomorrow for the digest."""
    tomorrow = (today or datetime.now(ET).date()) + timedelta(days=1)
    weekday = FIRST_WEEKDAY.get(edition)
    if weekday is None:
        return tomorrow
    return tomorrow + timedelta(days=(weekday - tomorrow.weekday()) % 7)


def fetch_rows(first_day: date, days: int = 10) -> list[dict[str, Any]]:
    sb = get_supabase_client()
    start = ET.localize(datetime.combine(first_day, datetime.min.time()))
    end = start + timedelta(days=days)
    out: list[dict[str, Any]] = []
    for offset in range(0, 50000, PAGE):
        q = (sb.table("screenings")
             .select("id,title,film_year,runtime_min,format,series,cost_text,start_at,theater,url")
             .gte("start_at", start.isoformat()).lt("start_at", end.isoformat())
             .order("start_at").order("id").range(offset, offset + PAGE - 1))
        rows = execute(q).data or []
        out.extend(rows)
        if len(rows) < PAGE:
            break
    return out


def write_files(issue: Issue, out_dir: Path, site: str, contact: str | None) -> tuple[Path, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = f"newsletter-{issue.start.isoformat()}"
    md = out_dir / f"{stem}.md"
    html = out_dir / f"{stem}.html"
    md.write_text(f"{issue.title}\n{issue.subtitle}\n\n{render_markdown(issue, site, contact)}")
    html.write_text(render_html(issue, site, contact))
    return md, html


def create_email(issue: Issue, body_html: str, api_key: str, publish: bool = False) -> dict[str, Any]:
    """Create the issue in Buttondown: a draft, or queued to send when `publish`."""
    payload = {
        "subject": issue.title,
        # plaintext = Markdown mode, which passes the compact HTML through untouched
        "body": "<!-- buttondown-editor-mode: plaintext -->\n" + body_html,
        "status": "about_to_send" if publish else "draft",
        "email_type": "public",
        "slug": f"{SLUGS.get(issue.edition, 'week-of')}-{issue.start.isoformat()}",
        "description": issue.subtitle,
        "metadata": {"start": issue.start.isoformat(), "films": str(len(issue.films)), "edition": issue.edition},
    }
    headers = {"Authorization": f"Token {api_key}", "Content-Type": "application/json"}
    if publish:
        # Buttondown refuses to create an email that sends at once unless the caller says it means it.
        headers["X-Buttondown-Live-Dangerously"] = "true"
    resp = requests.post(f"{BUTTONDOWN_API}/emails", json=payload, headers=headers, timeout=60)
    if not resp.ok:
        raise RuntimeError(f"Buttondown answered HTTP {resp.status_code}: {resp.text[:400]}")
    return resp.json() or {}


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--edition", choices=sorted(EDITIONS), default="weekend",
                   help="weekend (Friday to Sunday, the default), week (Monday to Sunday) or digest (ten days)")
    p.add_argument("--start", "--week", dest="start", type=date.fromisoformat,
                   help="first day the issue covers (default: the next Friday for weekend, the next Monday for week, tomorrow for digest)")
    p.add_argument("--days", type=int, help="days the issue covers (default: 3 for weekend, 7 for week, 10 for digest)")
    p.add_argument("--out", type=Path, default=Path("out"), help="where to write the .md / .html copies")
    p.add_argument("--publish", action="store_true", help="send instead of leaving a draft")
    p.add_argument("--no-send", action="store_true", help="only write the files")
    a = p.parse_args(argv)

    settings = site_settings()
    site = settings.get("url") or "https://damovies.org"
    contact = ((settings.get("newsletter") or {}).get("contact_email") or "").strip() or None
    start = a.start or default_start(edition=a.edition)
    days = a.days or EDITIONS[a.edition]["days"]
    rows = fetch_rows(start, days)
    issue = build_issue(rows, start, days, edition=a.edition)
    md_path, _ = write_files(issue, a.out, site, contact)
    log.info("newsletter: %s · %d films, %d showtimes → %s", issue.title, len(issue.films), issue.showtime_count, md_path)
    if not issue.films:
        print("::warning::newsletter: no screenings in the window; nothing sent to Buttondown", flush=True)
        return 0

    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if a.no_send or not api_key:
        why = "--no-send" if a.no_send else "BUTTONDOWN_API_KEY not set"
        print(f"::warning::newsletter: {why}; the issue was written to {md_path} and not sent to Buttondown", flush=True)
        return 0

    email = create_email(issue, render_email_html(issue, site, contact), api_key, publish=a.publish)
    state = "queued to send" if a.publish else "draft ready"
    log.info("newsletter: %s · email %s (%s)", state, email.get("id"), email.get("status"))
    print(f"::notice::newsletter: {state} — https://buttondown.com/emails/{email.get('id')}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

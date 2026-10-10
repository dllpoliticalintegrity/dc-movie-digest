"""Build the week's issue and put it in Buttondown as a draft.

    python -m scripts.newsletter.publish                      # the week starting today (ET)
    python -m scripts.newsletter.publish --week 2026-10-15 --out out --no-send   # files only
    python -m scripts.newsletter.publish --publish            # send it instead of drafting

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
from scripts.newsletter.build import ET, Issue, build_issue, render_html, render_markdown
from scripts.shared.supabase import execute, get_supabase_client
from scripts.shared.theaters import ROOT

log = logging.getLogger(__name__)
PAGE = 1000
BUTTONDOWN_API = "https://api.buttondown.com/v1"


def site_settings() -> dict[str, Any]:
    return yaml.safe_load((ROOT / "site.yaml").read_text()) or {}


def default_week_start(today: date | None = None) -> date:
    """The issue covers the send day through the following six days (Thursday → Wednesday)."""
    return today or datetime.now(ET).date()


def fetch_rows(week_start: date, days: int = 7) -> list[dict[str, Any]]:
    sb = get_supabase_client()
    start = ET.localize(datetime.combine(week_start, datetime.min.time()))
    end = start + timedelta(days=days)
    out: list[dict[str, Any]] = []
    for offset in range(0, 50000, PAGE):
        q = (sb.table("screenings")
             .select("id,title,film_year,director,runtime_min,format,series,description,poster_url,tmdb_poster,start_at,theater,url")
             .gte("start_at", start.isoformat()).lt("start_at", end.isoformat())
             .order("start_at").order("id").range(offset, offset + PAGE - 1))
        rows = execute(q).data or []
        out.extend(rows)
        if len(rows) < PAGE:
            break
    return out


def write_files(issue: Issue, out_dir: Path, site: str) -> tuple[Path, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = f"newsletter-{issue.week_start.isoformat()}"
    md = out_dir / f"{stem}.md"
    html = out_dir / f"{stem}.html"
    md.write_text(f"# {issue.title}\n\n{render_markdown(issue, site)}")
    html.write_text(render_html(issue, site))
    return md, html


def create_email(issue: Issue, markdown: str, api_key: str, publish: bool = False) -> dict[str, Any]:
    """Create the issue in Buttondown: a draft, or queued to send when `publish`."""
    payload = {
        "subject": issue.title,
        "body": "<!-- buttondown-editor-mode: plaintext -->\n" + markdown,   # plaintext = Markdown
        "status": "about_to_send" if publish else "draft",
        "email_type": "public",
        "slug": f"week-of-{issue.week_start.isoformat()}",
        "description": issue.subtitle,
        "metadata": {"week_start": issue.week_start.isoformat(), "films": str(len(issue.films))},
    }
    poster = next((f.poster for f in issue.picks if f.poster), None)
    if poster:
        payload["image"] = poster
    resp = requests.post(
        f"{BUTTONDOWN_API}/emails",
        json=payload,
        headers={"Authorization": f"Token {api_key}", "Content-Type": "application/json"},
        timeout=60,
    )
    if not resp.ok:
        raise RuntimeError(f"Buttondown answered HTTP {resp.status_code}: {resp.text[:400]}")
    return resp.json() or {}


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--week", type=date.fromisoformat, help="first day the issue covers (default: today, ET)")
    p.add_argument("--days", type=int, default=7)
    p.add_argument("--out", type=Path, default=Path("out"), help="where to write the .md / .html copies")
    p.add_argument("--publish", action="store_true", help="send instead of leaving a draft")
    p.add_argument("--no-send", action="store_true", help="only write the files")
    a = p.parse_args(argv)

    settings = site_settings()
    site = settings.get("url") or "https://damovies.org"
    week_start = a.week or default_week_start()
    rows = fetch_rows(week_start, a.days)
    issue = build_issue(rows, week_start, a.days)
    md_path, _ = write_files(issue, a.out, site)
    log.info("newsletter: %s · %d films, %d showtimes → %s", issue.title, len(issue.films), issue.showtime_count, md_path)
    if not issue.films:
        print("::warning::newsletter: no screenings in the window; nothing sent to Buttondown", flush=True)
        return 0

    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if a.no_send or not api_key:
        why = "--no-send" if a.no_send else "BUTTONDOWN_API_KEY not set"
        print(f"::warning::newsletter: {why}; the issue was written to {md_path} and not sent to Buttondown", flush=True)
        return 0

    email = create_email(issue, render_markdown(issue, site), api_key, publish=a.publish)
    state = "queued to send" if a.publish else "draft ready"
    log.info("newsletter: %s · email %s (%s)", state, email.get("id"), email.get("status"))
    print(f"::notice::newsletter: {state} — https://buttondown.com/emails/{email.get('id')}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

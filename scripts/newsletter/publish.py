"""Build the week's issue and put it in Substack as a draft.

    python -m scripts.newsletter.publish                 # the week starting next Thursday-window day
    python -m scripts.newsletter.publish --week 2026-10-15 --out out/   # write .md / .html, no Substack
    python -m scripts.newsletter.publish --publish       # publish and email instead of drafting

Substack has no public write API, so the draft goes through python-substack,
which talks to Substack's private API with the session cookie in
SUBSTACK_COOKIES (the browser's `substack.sid=...` cookie string). Without it,
or when scripts/site.yaml has no substack_url, the issue is only written to
--out and the run says so.
"""
from __future__ import annotations
import argparse
import logging
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
import yaml
from scripts.newsletter.build import ET, Issue, build_issue, render_html, render_markdown
from scripts.shared.supabase import execute, get_supabase_client
from scripts.shared.theaters import ROOT

log = logging.getLogger(__name__)
PAGE = 1000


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


def create_draft(issue: Issue, markdown: str, publication_url: str, cookies: str, publish: bool = False) -> dict[str, Any]:
    from substack import Api   # imported here so the builder needs no Substack dependency
    api = Api(cookies_string=cookies, publication_url=publication_url)
    result = api.create_draft_from_markdown(
        title=issue.title,
        subtitle=issue.subtitle,
        markdown=markdown,
        slug=f"week-of-{issue.week_start.isoformat()}",
        publish=publish,
        send=publish,
    )
    return result


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--week", type=date.fromisoformat, help="first day the issue covers (default: today, ET)")
    p.add_argument("--days", type=int, default=7)
    p.add_argument("--out", type=Path, default=Path("out"), help="where to write the .md / .html copies")
    p.add_argument("--publish", action="store_true", help="publish and email instead of leaving a draft")
    p.add_argument("--no-substack", action="store_true", help="only write the files")
    a = p.parse_args(argv)

    settings = site_settings()
    site = settings.get("url") or "https://damovies.org"
    week_start = a.week or default_week_start()
    rows = fetch_rows(week_start, a.days)
    issue = build_issue(rows, week_start, a.days)
    md_path, html_path = write_files(issue, a.out, site)
    log.info("newsletter: %s · %d films, %d showtimes → %s", issue.title, len(issue.films), issue.showtime_count, md_path)
    if not issue.films:
        print("::warning::newsletter: no screenings in the window; nothing sent to Substack", flush=True)
        return 0

    publication = (settings.get("substack_url") or "").strip()
    cookies = os.environ.get("SUBSTACK_COOKIES", "").strip()
    if a.no_substack or not publication or not cookies:
        why = "--no-substack" if a.no_substack else "no substack_url in scripts/site.yaml" if not publication else "SUBSTACK_COOKIES not set"
        print(f"::warning::newsletter: {why}; the issue was written to {md_path} and not sent to Substack", flush=True)
        return 0

    result = create_draft(issue, render_markdown(issue, site), publication, cookies, publish=a.publish)
    draft = result.get("draft") or {}
    log.info("newsletter: %s draft %s (%s)", "published" if a.publish else "created", draft.get("id"), draft.get("draft_title"))
    print(f"::notice::newsletter: {'published' if a.publish else 'draft ready'} — {publication.rstrip('/')}/publish/post/{draft.get('id')}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

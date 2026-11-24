"""Read the screenings the post is built from.

The job only reads, so it uses the anon key when there is one (the table is
public to read) and falls back to the service role key the other jobs use.
"""
from __future__ import annotations
import json
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import requests
from scripts.newsletter.build import ET, local_dt

PAGE = 1000   # Supabase's response cap
COLUMNS = "id,title,film_year,director,runtime_min,format,series,description,tmdb_poster,tmdb_id,start_at,theater,url,cost_text,updated_at"


def load_dotenv(path: Path | None = None) -> None:
    """Put the repo's .env into the environment (existing variables win)."""
    env = path or Path(__file__).resolve().parents[2] / ".env"
    if not env.exists():
        return
    for line in env.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


def credentials() -> tuple[str, str]:
    url = (os.environ.get("SUPABASE_URL") or os.environ.get("VITE_SUPABASE_URL") or "").strip().rstrip("/")
    key = (os.environ.get("SUPABASE_ANON_KEY") or os.environ.get("VITE_SUPABASE_ANON_KEY")
           or os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not url or not key or url.startswith("$") or key.startswith("$"):
        raise RuntimeError("SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) must be set, in the environment or in .env")
    return url, key


def fetch_rows(first_day: date, last_day: date) -> list[dict[str, Any]]:
    """Every screening from `first_day` through `last_day` (Eastern time), oldest first."""
    url, key = credentials()
    start = ET.localize(datetime.combine(first_day, datetime.min.time()))
    end = ET.localize(datetime.combine(last_day + timedelta(days=1), datetime.min.time()))
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    out: list[dict[str, Any]] = []
    for offset in range(0, 200_000, PAGE):
        params = [("select", COLUMNS), ("start_at", f"gte.{start.isoformat()}"), ("start_at", f"lt.{end.isoformat()}"),
                  ("order", "start_at,id"), ("offset", str(offset)), ("limit", str(PAGE))]
        r = requests.get(f"{url}/rest/v1/screenings", params=params, headers=headers, timeout=60)
        if not r.ok:
            raise RuntimeError(f"Supabase answered HTTP {r.status_code}: {r.text[:300]}")
        rows = r.json()
        out.extend(rows)
        if len(rows) < PAGE:
            break
    return out


def read_rows(path: Path) -> list[dict[str, Any]]:
    """Rows saved earlier with --save-rows (for replaying a day, and for tests)."""
    return json.loads(path.read_text())


def stale_reason(rows: list[dict[str, Any]], day: date, max_age_hours: float, now: datetime | None = None) -> str | None:
    """Why `day`'s showtimes look out of date, or None when they were refreshed recently."""
    stamps = [r["updated_at"] for r in rows if r.get("updated_at") and local_dt(r["start_at"]).date() == day]
    if not stamps:
        return None
    newest = max(datetime.fromisoformat(s.replace("Z", "+00:00")) for s in stamps)
    age = ((now or datetime.now(timezone.utc)) - newest).total_seconds() / 3600
    if age > max_age_hours:
        return (f"showtimes for {day.isoformat()} were last refreshed {age:.0f} hours ago "
                f"({newest.astimezone(ET):%a %b %d %I:%M %p} ET); the limit is {max_age_hours:g} hours")
    return None

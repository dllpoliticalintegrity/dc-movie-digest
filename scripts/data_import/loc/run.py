"""Library of Congress film screenings (Packard Campus Theater in Culpeper and
the Capitol Hill buildings).

loc.gov's events search answers in JSON with `?fo=json`; filtering on the
"film and video screenings" subject gives every upcoming screening with
local start/end, building and room, a short description that ends with the
credit line ("Directed by Delmer Daves. Color, 100 min. NR.") and the year in
the title ("The Red House (1947)").
"""
from __future__ import annotations
import logging
import re
from datetime import datetime, timedelta
from dateutil import parser as dparser
import pytz
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, parse_runtime, split_title_year, stable_id
from scripts.shared import http

log = logging.getLogger(__name__)

SITE = "https://www.loc.gov"
EVENTS_URL = f"{SITE}/events/"
PARAMS = {"fa": "subject:film and video screenings", "fo": "json", "c": "50"}
ET = pytz.timezone("America/New_York")
MAX_PAGES = 5
TIMEOUT = 120  # loc.gov search is slow

_DIRECTED_RE = re.compile(r"Directed by\s+(?P<name>[^.]+?)\.(?:\s|$)")
_TITLE_NOTE_RE = re.compile(r"\s+Presented by.*$|\s+Not Rated$", re.I)


def campus_theater(item: dict) -> str | None:
    campus = (item.get("campus") or item.get("venue_campus") or "").lower().replace("_", " ")
    if "packard" in campus:
        return "packard-campus"
    if "main" in campus or "capitol" in campus:
        return "library-of-congress"
    return None


def parse_results(data: dict) -> list[RawCandidate]:
    out: list[RawCandidate] = []
    for r in data.get("results") or []:
        item = r.get("item") or {}
        if "film and video screenings" not in [c.lower() for c in (item.get("categories") or [])]:
            continue
        if item.get("event_status") in ("cancelled", "canceled", "postponed"):
            continue
        start = item.get("event_start") or item.get("event_start_date_utc")
        if not start:
            continue
        out.append({
            "event_id": str(item.get("event_id") or r.get("id")),
            "title": (r.get("title") or item.get("tag_line") or "").strip(),
            "start": start,
            "end": item.get("event_end"),
            "campus": item.get("campus") or item.get("venue_campus"),
            "room": item.get("room"),
            "series": item.get("event_series"),
            "description": clean_text(item.get("short_description") or (r.get("description") or [None])[0]),
            "url": r.get("url"),
            "ticket_link": item.get("ticket_link"),
            "attendance": item.get("attendance_conditions"),
            "image": (r.get("image_url") or [None])[0],
        })
    return out


class LOCSource(SourceBase):
    source_key = "loc"
    schedule = "30 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        out: list[RawCandidate] = []
        url: str | None = EVENTS_URL
        params: dict | None = dict(PARAMS)
        for _ in range(MAX_PAGES):
            if not url:
                break
            # loc.gov answers 503 or drops the connection mid-response now and then: http.get retries those
            resp = http.get(url, params=params, headers={"Accept": "application/json"}, timeout=TIMEOUT)
            data = resp.json()
            out.extend(parse_results(data))
            nxt = (data.get("pagination") or {}).get("next")
            url = nxt if nxt else None
            params = {"fo": "json"} if url and "fo=json" not in url else None
        log.info("loc: %d screenings", len(out))
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        theater = campus_theater(raw)
        title_clean = _TITLE_NOTE_RE.sub("", raw.get("title") or "").replace("*", "").strip()
        title, year = split_title_year(title_clean)
        if not title or not theater:
            return []
        try:
            start = dparser.isoparse(raw["start"])
        except (ValueError, TypeError):
            return []
        if start.tzinfo is None:
            start = ET.localize(start)
        start = start.astimezone(ET)
        end = None
        if raw.get("end"):
            try:
                e = dparser.isoparse(raw["end"])
                end = (ET.localize(e) if e.tzinfo is None else e).astimezone(ET).isoformat()
            except ValueError:
                end = None
        desc = raw.get("description") or ""
        m = _DIRECTED_RE.search(desc)
        runtime = parse_runtime(desc)
        room = raw.get("room")
        description = desc
        if room:
            description = f"{room}. {desc}".strip()
        payload = {
            "title": title,
            "film_year": year,
            "director": clean_text(m.group("name")) if m else None,
            "runtime_min": runtime,
            "format": detect_format(desc),
            "series": raw.get("series"),
            "description": description or None,
            "poster_url": raw.get("image"),
            "start_at": start.isoformat(),
            "end_at": end if end else ((start + timedelta(minutes=runtime)).isoformat() if runtime else None),
            "theater": theater,
            "url": raw.get("ticket_link") or raw.get("url") or EVENTS_URL,
            "cost_text": "Free" if (raw.get("attendance") or "none") in ("none", "free") and not raw.get("ticket_link") else None,
            "source_url": EVENTS_URL,
        }
        return [{"external_id": stable_id(theater, raw["event_id"]), "payload": payload}]


if __name__ == "__main__":
    main_for(LOCSource)

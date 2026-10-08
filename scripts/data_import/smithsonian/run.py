"""Smithsonian museum film screenings via the Smithsonian-wide Trumba calendar.

The museums' own sites (asia.si.edu, hirshhorn.si.edu) sit behind a bot
challenge, but the calendar feeding them is public JSON at trumba.com. Each
event carries local start/end plus an offset, a Venue custom field (which
museum), a Categories field ("Films"), series names, cost and a ticket link.
Only venues mapped in VENUES become screenings.
"""
from __future__ import annotations
import logging
import re
from datetime import datetime, timedelta, timezone
from dateutil import parser as dparser
import requests
from bs4 import BeautifulSoup
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, parse_director, parse_runtime, split_title_year, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT

log = logging.getLogger(__name__)

FEED_URL = "https://www.trumba.com/calendars/smithsonian-events.json"
DAYS_AHEAD = 120

# Trumba "Venue" custom field → theaters.yaml slug
VENUES = {
    "asian art museum": "freer",
    "freer gallery of art": "freer",
    "national museum of asian art": "freer",
    "hirshhorn museum": "hirshhorn",
    "hirshhorn museum and sculpture garden": "hirshhorn",
}
_YEAR_IN_TEXT_RE = re.compile(r"\((?:[^()]*?,\s*)?((?:19|20)\d{2})(?:,[^()]*)?\)")


def _fields(ev: dict) -> dict[str, str]:
    out: dict[str, str] = {}
    for f in ev.get("customFields") or []:
        label, value = (f.get("label") or "").strip(), (f.get("value") or "").strip()
        if label and value:
            out[label] = value
    return out


def _href(html: str | None) -> str | None:
    if not html:
        return None
    a = BeautifulSoup(html, "html.parser").find("a", href=True)
    return a["href"] if a else None


def _local(dt_text: str, offset: str | None) -> datetime | None:
    try:
        naive = dparser.isoparse(dt_text)
    except (ValueError, TypeError):
        return None
    if naive.tzinfo:
        return naive
    off = offset or "-0500"
    sign = -1 if off.startswith("-") else 1
    tz = timezone(sign * timedelta(hours=int(off[1:3]), minutes=int(off[3:5])))
    return naive.replace(tzinfo=tz)


def parse_feed(events: list[dict]) -> list[RawCandidate]:
    out: list[RawCandidate] = []
    for ev in events:
        if ev.get("canceled"):
            continue
        fields = _fields(ev)
        categories = (fields.get("Categories") or "").lower()
        cal = (ev.get("categoryCalendar") or "").lower()
        if "film" not in categories and "films" not in cal:
            continue
        if (ev.get("locationType") or "").lower() == "online":
            continue
        venue = (fields.get("Venue") or ev.get("location") or "").strip().lower()
        theater = VENUES.get(venue)
        if not theater:
            continue
        out.append({
            "event_id": str(ev.get("eventID")),
            "title": (ev.get("title") or "").strip(),
            "start": ev.get("startDateTime"),
            "end": ev.get("endDateTime"),
            "offset": ev.get("startTimeZoneOffset"),
            "theater": theater,
            "room": fields.get("Event Location"),
            "cost": clean_text(fields.get("Cost")),
            "ticket_url": _href(fields.get("Get Tickets/Register")) or ev.get("permaLinkUrl"),
            "series": ", ".join(ev.get("eventSeries") or []) or None,
            "description": clean_text(ev.get("description"), ) if ev.get("description") else None,
            "image": (ev.get("eventImage") or {}).get("url"),
        })
    return out


class SmithsonianSource(SourceBase):
    source_key = "smithsonian"
    schedule = "35 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        params = {"startdate": datetime.now().strftime("%Y%m%d"), "days": DAYS_AHEAD, "search": "film"}
        resp = requests.get(FEED_URL, params=params, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT)
        resp.raise_for_status()
        events = resp.json()
        items = parse_feed(events if isinstance(events, list) else [])
        log.info("smithsonian: %d film screenings at mapped venues (of %d feed events)", len(items), len(events))
        return items

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        start = _local(raw.get("start") or "", raw.get("offset"))
        title, year = split_title_year(raw.get("title") or "")
        if not start or not title:
            return []
        end = _local(raw["end"], raw.get("offset")) if raw.get("end") else None
        desc = raw.get("description") or ""
        if year is None:
            m = _YEAR_IN_TEXT_RE.search(desc)
            year = int(m.group(1)) if m else None
        description = desc
        if raw.get("room"):
            description = f"{raw['room']}. {desc}".strip()
        payload = {
            "title": title,
            "film_year": year,
            "director": parse_director(desc),
            "runtime_min": parse_runtime(desc),
            "format": detect_format(desc, title),
            "series": raw.get("series"),
            "description": description[:1200] or None,
            "poster_url": raw.get("image"),
            "start_at": start.isoformat(),
            "end_at": end.isoformat() if end else None,
            "theater": raw["theater"],
            "url": raw.get("ticket_url"),
            "cost_text": raw.get("cost"),
            "source_url": FEED_URL,
        }
        return [{"external_id": stable_id(raw["theater"], raw["event_id"]), "payload": payload}]


if __name__ == "__main__":
    main_for(SmithsonianSource)

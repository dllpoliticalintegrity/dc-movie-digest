"""Miracle Theatre (Barracks Row, DC).

Film programming is ticketed through Veezi, whose public sessions page embeds
one JSON-LD event per showtime (ISO start with offset, duration, purchase
URL) and renders the same list as HTML. Veezi knows nothing about year or
director, so those stay empty unless TMDB enrichment fills them in.
"""
from __future__ import annotations
import json
import logging
import re
from datetime import datetime, timedelta
from dateutil import parser as dparser
import pytz
import requests
from bs4 import BeautifulSoup
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import split_title_year, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT

log = logging.getLogger(__name__)

SITE = "https://themiracletheatre.com"
SITE_TOKEN = "m8rg867jdpj1g3vn7sq1f1wfg4"
SESSIONS_URL = f"https://ticketing.useast.veezi.com/sessions/?siteToken={SITE_TOKEN}"
THEATER = "miracle-theatre"
ET = pytz.timezone("America/New_York")
_ISO_DUR_RE = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?")
_PURCHASE_ID_RE = re.compile(r"/purchase/(\d+)")


def _duration_minutes(iso: str | None) -> int | None:
    if not iso:
        return None
    m = _ISO_DUR_RE.fullmatch(iso.strip())
    if not m:
        return None
    total = int(m.group(1) or 0) * 60 + int(m.group(2) or 0)
    return total or None


def parse_sessions(html: str) -> list[RawCandidate]:
    """Veezi sessions page → one raw row per JSON-LD event (falls back to the HTML list)."""
    soup = BeautifulSoup(html, "html.parser")
    out: list[RawCandidate] = []
    for script in soup.select("script[type='application/ld+json']"):
        try:
            data = json.loads(script.string or "")
        except json.JSONDecodeError:
            continue
        events = data if isinstance(data, list) else [data]
        for ev in events:
            if not isinstance(ev, dict) or ev.get("@type") not in ("VisualArtsEvent", "ScreeningEvent", "Event"):
                continue
            if not ev.get("name") or not ev.get("startDate"):
                continue
            out.append({
                "title": ev["name"].strip(),
                "start": ev["startDate"],
                "duration_min": _duration_minutes(ev.get("duration")),
                "url": ev.get("url"),
            })
    if out:
        return out
    # HTML fallback: div.date > h3.date-title ("Friday 6, November") + div.film
    for date_block in soup.select("div.date"):
        heading = date_block.select_one("h3.date-title")
        if not heading:
            continue
        for film in date_block.select("div.film"):
            title_el = film.select_one("h3.title")
            if not title_el:
                continue
            for a in film.select("ul.session-times li a[href]"):
                t = a.select_one("time")
                if not t:
                    continue
                out.append({"title": title_el.get_text(" ", strip=True), "date_text": heading.get_text(" ", strip=True),
                            "time_text": t.get_text(" ", strip=True), "url": a["href"], "duration_min": None})
    return out


def _start(raw: RawCandidate, today: datetime | None = None) -> datetime | None:
    if raw.get("start"):
        try:
            dt = dparser.isoparse(raw["start"])
        except ValueError:
            return None
        return dt if dt.tzinfo else ET.localize(dt)
    # "Friday 6, November" + "7:00 PM", no year: next occurrence on or after today
    today = today or datetime.now(ET)
    m = re.match(r"\w+\s+(\d{1,2}),\s*(\w+)", raw.get("date_text") or "")
    if not m:
        return None
    try:
        naive = dparser.parse(f"{m.group(2)} {m.group(1)} {today.year} {raw.get('time_text') or '12:00 AM'}")
    except (ValueError, OverflowError):
        return None
    local = ET.localize(naive)
    if local.date() < today.date() - timedelta(days=7):
        local = ET.localize(naive.replace(year=naive.year + 1))
    return local


class MiracleSource(SourceBase):
    source_key = "miracle"
    schedule = "15 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        resp = requests.get(SESSIONS_URL, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT)
        resp.raise_for_status()
        items = parse_sessions(resp.text)
        log.info("miracle: %d sessions", len(items))
        return items

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        start = _start(raw)
        title, year = split_title_year(raw.get("title") or "")
        if not start or not title:
            return []
        m = _PURCHASE_ID_RE.search(raw.get("url") or "")
        duration = raw.get("duration_min")
        payload = {
            "title": title,
            "film_year": year,
            "director": None,
            "runtime_min": duration,
            "format": None,
            "series": None,
            "description": None,
            "start_at": start.isoformat(),
            "end_at": (start + timedelta(minutes=duration)).isoformat() if duration else None,
            "theater": THEATER,
            "url": raw.get("url") or SITE,
            "cost_text": None,
            "source_url": SESSIONS_URL,
        }
        return [{"external_id": stable_id(THEATER, m.group(1) if m else start.isoformat(), title), "payload": payload}]


if __name__ == "__main__":
    main_for(MiracleSource)

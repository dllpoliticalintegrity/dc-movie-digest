"""4EYE Film Center, the nonprofit art house at the Revada Arts Center in Southwest DC.

The site's "What's On" page (4eyefilmcenter.org/now-playing/) lists every
upcoming screening as a card: title, time, price, poster and a link to the
showing's own ticket page on EvolvArts (patron.4eyefilmcenter.org), whose id is
stable per showing. Later days group their cards under a block whose id is the
date ("day-2026-11-12") and the cards give only the time; this week's cards
read "Fri Nov 6 · 7:00 PM", with no year, so the scraper takes the year in
which that date falls on the stated weekday, nearest to today.

Two other routes are left alone: the WordPress REST API, which robots.txt
keeps crawlers off, and the EvolvArts catalog, which carries the same data
but answers GitHub's runners with a reCAPTCHA "Checking your browser" page.
"""
from __future__ import annotations
import logging
import re
from datetime import date, datetime, timedelta
import pytz
from bs4 import BeautifulSoup
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, smart_title, split_title_year, stable_id
from scripts.shared import http

log = logging.getLogger(__name__)

SITE = "https://4eyefilmcenter.org"
NOW_PLAYING_URL = f"{SITE}/now-playing/"
THEATER = "4eye-film-center"
ET = pytz.timezone("America/New_York")
_WHEN_RE = re.compile(r"(?P<dow>Mon|Tue|Wed|Thu|Fri|Sat|Sun)\w*\s+(?P<mon>[A-Za-z]{3})\w*\s+(?P<day>\d{1,2})\D+?"
                      r"(?P<h>\d{1,2})(?::(?P<m>\d{2}))?\s*(?P<ampm>[AaPp][Mm])")
_TIME_RE = re.compile(r"(?P<h>\d{1,2})(?::(?P<m>\d{2}))?\s*(?P<ampm>[AaPp][Mm])")
_DAY_ID_RE = re.compile(r"^day-(\d{4}-\d{2}-\d{2})$")
_TICKET_RE = re.compile(r"patron\.4eyefilmcenter\.org/ticketing/4eye/(?P<id>[0-9a-f-]{36})")
_DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def parse_when(text: str, today: date) -> datetime | None:
    """'Fri Nov 6 · 7:00 PM' → the local datetime, in the year (around today's)
    where Nov 6 is a Friday, or the nearest one when none of them is."""
    m = _WHEN_RE.search(text or "")
    if not m:
        return None
    try:
        month = datetime.strptime(m["mon"].title(), "%b").month
    except ValueError:
        return None
    hour = int(m["h"]) % 12 + (12 if m["ampm"].lower() == "pm" else 0)
    candidates = []
    for year in (today.year - 1, today.year, today.year + 1):
        try:
            d = date(year, month, int(m["day"]))
        except ValueError:
            continue
        candidates.append((_DOW[d.weekday()] != m["dow"], abs((d - today).days), d))
    if not candidates:
        return None
    _, _, d = min(candidates)
    return ET.localize(datetime(d.year, d.month, d.day, hour, int(m["m"] or 0)))


def at_time(day: str, text: str) -> datetime | None:
    """'2026-11-12' and '3:00 PM' → the local datetime."""
    m = _TIME_RE.search(text or "")
    if not m:
        return None
    hour = int(m["h"]) % 12 + (12 if m["ampm"].lower() == "pm" else 0)
    d = date.fromisoformat(day)
    return ET.localize(datetime(d.year, d.month, d.day, hour, int(m["m"] or 0)))


def parse_now_playing(page: str) -> list[RawCandidate]:
    soup = BeautifulSoup(page, "html.parser")
    out: list[RawCandidate] = []
    seen: set[str] = set()
    for card in soup.select("article.showtimes__card"):
        title = card.select_one(".showtimes__title")
        when = card.select_one(".showtimes__when")
        buy = card.select_one(".showtimes__buy a[href]")
        ticket = _TICKET_RE.search(buy["href"]) if buy else None
        if not title or not when or not ticket or ticket["id"] in seen:
            continue
        seen.add(ticket["id"])
        day_block = card.find_parent(class_="showtimes__day")
        day = _DAY_ID_RE.match((day_block.get("id") or "") if day_block else "")
        poster = card.select_one("img.showtimes__poster")
        chips = [c.get_text(" ", strip=True) for c in card.select(".showtimes__chips > *") if c.get_text(strip=True)]
        out.append({
            "ticket_id": ticket["id"],
            "ticket_url": buy["href"],
            "title": title.get_text(" ", strip=True),
            "when": when.get_text(" ", strip=True),
            "day": day.group(1) if day else None,
            "chips": chips,
            "button": buy.get_text(" ", strip=True),
            "poster": poster.get("src") if poster else None,
        })
    return out


class FourEyeSource(SourceBase):
    source_key = "4eye"
    schedule = "58 8 * * *"
    lists_full_schedule = True

    def __init__(self, today: date | None = None) -> None:
        self.today = today

    def fetch(self) -> list[RawCandidate]:
        resp = http.get(NOW_PLAYING_URL)
        items = parse_now_playing(resp.text)
        if not items:
            # An empty listing and a page whose markup changed look the same here:
            # keep what is already listed rather than prune it.
            self.lists_full_schedule = False
            title = re.search(r"<title>([^<]*)", resp.text)
            log.warning("4eye: no screenings on the What's On page (HTTP %s, %d bytes, title %r)",
                        resp.status_code, len(resp.text), title.group(1) if title else None)
        log.info("4eye: %d screenings", len(items))
        return items

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        # the site spells one title with both ' and ’ ("All the President’s Men")
        name = (clean_text(raw.get("title")) or "").replace("’", "'")
        if not name:
            return []
        title, year = split_title_year(name)
        if title.isupper():
            title = smart_title(title)
        if raw.get("day"):
            local = at_time(raw["day"], raw.get("when") or "")
        else:
            local = parse_when(raw.get("when") or "", self.today or datetime.now(ET).date())
        if local is None:
            return []
        chips = [c for c in raw.get("chips") or [] if c]
        payload = {
            "title": title,
            "film_year": year,
            "director": None,
            "runtime_min": None,
            "format": detect_format(name, *chips),
            "series": chips[0] if chips else None,
            "description": None,
            "poster_url": raw.get("poster") or None,
            "start_at": local.isoformat(),
            "end_at": None,
            "theater": THEATER,
            "url": raw.get("ticket_url") or NOW_PLAYING_URL,
            "cost_text": "Sold out" if "sold out" in (raw.get("button") or "").lower() else None,
            "source_url": NOW_PLAYING_URL,
        }
        return [{"external_id": stable_id(THEATER, raw["ticket_id"]), "payload": payload}]


if __name__ == "__main__":
    main_for(FourEyeSource)

"""Shared scraper for chain multiplexes (AMC, Regal) via Fandango's listings JSON.

AMC's and Regal's own sites sit behind Cloudflare challenges that block both
plain HTTP and headless browsers. Fandango's site loads its theater pages from
two JSON endpoints that answer plain requests carrying a fandango.com Referer:

  GET /napi/theaterCalendar/{FID}                       dates with showtimes
  GET /napi/theaterMovieShowtimes/{FID}?startDate=...   one day of showtimes

These endpoints are undocumented and Fandango's terms of use restrict automated
access, so keep the footprint small: one theater-day per request, a pause
between requests, and only DAYS_AHEAD days of a rolling window.

A multiplex lists 30–90 showtimes a day, so the window is short. Each run sees
the whole window, so showtimes that vanish from it are pruned.
"""
from __future__ import annotations
import logging
import re
import time
from datetime import date, datetime, timedelta
from typing import Any
import pytz
import requests
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening
from scripts.shared.films import clean_text, stable_id
from scripts.shared.http import BROWSER_UA, TIMEOUT, warn_blocked
from scripts.shared.theaters import load_theaters

log = logging.getLogger(__name__)

NAPI = "https://www.fandango.com/napi"
HEADERS = {
    "User-Agent": BROWSER_UA,
    "Accept": "application/json",
    "Referer": "https://www.fandango.com/",   # without it the API answers 403
}
ET = pytz.timezone("America/New_York")
DAYS_AHEAD = 14
PAUSE_S = 0.6

# "Pan's Labyrinth 20th Anniversary", "9 to 5 Re-Release", "Avengers Endgame: Encore",
# "Moonlight 10th Anniversary Remastered": the bracketed year on these is the
# reissue's, not the film's, so the year is dropped and left to TMDB.
_REISSUE_RE = re.compile(
    r"\s*[-–:]?\s*\(?\b("
    r"\d+(?:st|nd|rd|th)\s+anniversary(?:\s+(?:remaster(?:ed)?|restoration|re-?release|edition))?"
    r"|(?:4k\s+)?restoration|re-?release|remaster(?:ed)?|encore"
    r")\b\)?\s*$",
    re.IGNORECASE,
)
_IMAX_SUFFIX_RE = re.compile(r"\s*[-–:]\s*the imax experience\s*$", re.IGNORECASE)
_TRAILING_YEAR_RE = re.compile(r"\s*\((\d{4})\)\s*$")

# Amenities that say something about the show worth printing. Seating,
# captioning devices and pass restrictions are left out.
_NOTE_AMENITIES = (
    "Dolby Cinema", "PRIME", "RPX", "4DX", "ScreenX", "IMAX", "RealD 3D", "Digital 3D",
    "Open caption", "Q&A", "Early Access", "Sensory Friendly", "Subtitles", "Language",
)


def clean_title(raw: str) -> tuple[str, int | None, str | None]:
    """(title, year, reissue note) from a Fandango title like "Gilda 80th Anniversary (2026)"."""
    title = (raw or "").strip()
    year: int | None = None
    m = _TRAILING_YEAR_RE.search(title)
    if m:
        year = int(m.group(1))
        title = title[:m.start()].strip()
    title = _IMAX_SUFFIX_RE.sub("", title).strip()
    note = None
    m = _REISSUE_RE.search(title)
    if m and m.start() > 0:   # a film actually called "Encore" keeps its name
        note = m.group(1)
        title = title[:m.start()].strip(" -–:")
        year = None
    return title, year, note


def format_of(amenities: list[str]) -> str:
    names = [a.lower() for a in amenities]
    imax = any("imax" in a for a in names)
    if any("70mm" in a for a in names):
        return "imax70" if imax else "70mm"
    if any("35mm" in a for a in names):
        return "35mm"
    return "imax" if imax else "digital"


def notes_of(amenities: list[str]) -> list[str]:
    seen: list[str] = []
    for a in amenities:
        if any(k.lower() in a.lower() for k in _NOTE_AMENITIES) and a not in seen:
            seen.append(a)
    return seen


def parse_day(payload: dict[str, Any], fandango_id: str) -> list[RawCandidate]:
    """One theaterMovieShowtimes response → one row per showtime."""
    vm = payload.get("viewModel") or {}
    out: list[RawCandidate] = []
    for movie in vm.get("movies") or []:
        for variant in movie.get("variants") or []:
            for group in variant.get("amenityGroups") or []:
                amenities = [a.get("name") for a in group.get("amenities") or [] if a.get("name")]
                for show in group.get("showtimes") or []:
                    if show.get("expired") or not show.get("ticketingDate"):
                        continue
                    out.append({
                        "fandango_id": fandango_id,
                        "movie_id": movie.get("id"),
                        "title": movie.get("title") or "",
                        "runtime": movie.get("runtime"),
                        "release_date": movie.get("releaseDate"),
                        "format_header": variant.get("filmFormatHeader"),
                        "amenities": amenities,
                        "ticketing_date": show["ticketingDate"],   # "2026-10-10+12:30", theater-local
                        "showtime_key": show.get("showtimeHashCode") or show.get("id"),
                        "sold_out": bool(show.get("isSoldOut")),
                    })
    return out


def window_dates(calendar: dict[str, Any], today: date, days: int | None = None) -> list[str]:
    last = today + timedelta(days=(days or DAYS_AHEAD) - 1)
    out = []
    for d in calendar.get("showtimeDates") or []:
        try:
            day = date.fromisoformat(d)
        except (TypeError, ValueError):
            continue
        if today <= day <= last:
            out.append(d)
    return out


class FandangoSource(SourceBase):
    """Subclasses set source_key and chain_page(theater, day) for the "more info" link."""

    lists_full_schedule = True

    def theaters(self) -> dict[str, str]:
        """fandango_id → theater slug for every enabled theater this source lists."""
        if getattr(self, "_theaters", None) is None:
            self._theaters = self._load_theaters()
        return self._theaters

    def _load_theaters(self) -> dict[str, str]:
        return {
            str(t["fandango_id"]): slug
            for slug, t in load_theaters().items()
            if t.get("source") == self.source_key and t.get("enabled") and t.get("fandango_id")
        }

    def chain_page(self, theater: dict[str, Any], day: str) -> str:
        return theater["url"]

    def _get(self, session: requests.Session, url: str, **params: Any) -> dict[str, Any] | None:
        resp = session.get(url, params=params or None, headers=HEADERS, timeout=TIMEOUT)
        if resp.status_code in (403, 429):
            warn_blocked(self.source_key, url, resp.status_code)
            return None
        resp.raise_for_status()
        return resp.json()

    def _partial(self, out: list[RawCandidate]) -> list[RawCandidate]:
        """Blocked part-way: stage what we have, but never prune on an incomplete view."""
        self.lists_full_schedule = False
        return out

    def fetch(self) -> list[RawCandidate]:
        today = datetime.now(ET).date()
        session = requests.Session()
        out: list[RawCandidate] = []
        for fid, slug in self.theaters().items():
            cal = self._get(session, f"{NAPI}/theaterCalendar/{fid}")
            if cal is None:
                return self._partial(out)
            rows = 0
            for day in window_dates(cal, today):
                time.sleep(PAUSE_S)
                data = self._get(session, f"{NAPI}/theaterMovieShowtimes/{fid}",
                                 startDate=day, isdesktop="true", partnerRestrictedTicketing="")
                if data is None:
                    return self._partial(out)
                items = parse_day(data, fid)
                rows += len(items)
                out.extend(items)
            log.info("%s: %s (%s) → %d showtimes", self.source_key, slug, fid, rows)
            time.sleep(PAUSE_S)
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        slug = self.theaters().get(str(raw.get("fandango_id")))
        title, year, reissue = clean_title(raw.get("title") or "")
        if not slug or not title:
            return []
        try:
            day, hm = str(raw["ticketing_date"]).split("+")
            local = ET.localize(datetime.strptime(f"{day} {hm}", "%Y-%m-%d %H:%M"))
        except (KeyError, ValueError):
            return []
        theater = load_theaters()[slug]
        amenities = raw.get("amenities") or []
        # A booking whose title carries no year and whose release date is missing or
        # years old is a repertory screening ("In the Mouth of Madness", a 2013
        # film brought back): keep the original year when Fandango has it.
        repertory = False
        if year is None and not reissue and not _TRAILING_YEAR_RE.search(raw.get("title") or ""):
            released = str(raw.get("release_date") or "")[:4]
            if not released.isdigit():
                repertory = True
            elif int(released) <= local.year - 2:
                repertory, year = True, int(released)
        # "Fathom Events" marks an event booking; "Fathom Features" is only Fathom's
        # first-run distribution label (LAIKA's "Wildwood" at 17 theaters), not an event.
        fathom = any("fathom" in a.lower() and "feature" not in a.lower() for a in amenities)
        series = ("Fathom Events" if fathom else "Re-release" if reissue
                  else "Repertory" if repertory else None)
        notes = []
        if reissue:
            notes.append(reissue[0].upper() + reissue[1:])
        notes.extend(notes_of(amenities))
        if raw.get("sold_out"):
            notes.append("Sold out")
        runtime = raw.get("runtime") if isinstance(raw.get("runtime"), int) and raw["runtime"] > 0 else None
        payload = {
            "title": title,
            "film_year": year,
            "director": None,
            "runtime_min": runtime,
            "format": format_of(amenities),
            "series": series,
            "description": clean_text(". ".join(notes)) if notes else None,
            "poster_url": None,
            "start_at": local.isoformat(),
            "end_at": (local + timedelta(minutes=runtime)).isoformat() if runtime else None,
            "theater": slug,
            "url": self.chain_page(theater, day),
            "cost_text": None,
            "source_url": theater["url"],
        }
        key = raw.get("showtime_key") or f"{raw.get('movie_id')}|{raw['ticketing_date']}"
        return [{"external_id": stable_id(slug, key), "payload": payload}]

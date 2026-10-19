"""LOOK Dine-In Cinemas around DC (Reston Town Center, Tysons at the Boro).

lookcinemas.com runs on a ticketing platform whose GraphQL endpoint answers
plain POSTs that name the site and circuit in headers. `showingsForDate`
returns one day of one site's showings, each with its film, a title class
("Studio" for first-run, "Flashback Cinema", "Fright Nights", "MET Opera", …)
and showing badges ("70 mm", "Free!", "Q&As", …). The class and badge names
come from the site's client config; the ids below are the ones it uses.

LOOK is a first-run chain, so its theaters are marked `multiplex` and the site
shows only the special screenings: the series below, film prints and older films.
Each film carries LOOK's own TMDB id, which the payload passes on: TMDB
enrichment then takes the year from that film rather than searching by title
(LOOK's release date is the booking's, not the film's, for an encore).
"""
from __future__ import annotations
import logging
import random
import re
import time
from datetime import datetime, timedelta
import pytz
import requests
from dateutil import parser as dparser
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, split_title_year, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT, ATTEMPTS, is_transient

log = logging.getLogger(__name__)

SITE = "https://www.lookcinemas.com"
GRAPHQL = f"{SITE}/graphql"
CIRCUIT_ID = "136"
ET = pytz.timezone("America/New_York")
DAYS_AHEAD = 35        # LOOK publishes about five weeks out

# LOOK site id → (theaters.yaml slug, path segment on lookcinemas.com)
SITES = {
    "271": ("look-reston", "reston"),
    "272": ("look-tysons", "tysons"),
}

# Title classes that mark a special booking → the series name to show.
SERIES_CLASSES = {
    "556": "Fright Nights",
    "557": "Flashback Cinema",
    "558": "Q&A",
    "571": "LOOK Exclusive",
    "572": "Surprise Screening",
    "573": "Crafty Cinema",
    "574": "Film Festival",
    "575": "Holiday Series",
    "576": "Summer Series",
    "582": "Special Event",
    "1082": "Met Opera",
}
# Classes that are not public film screenings: private-party placeholders,
# hidden internal bookings and sports broadcasts.
SKIP_CLASSES = {"620", "664", "808"}
# Badges that mark a series when the title class does not.
SERIES_BADGES = {
    "2272": "Flashback Cinema",
    "2443": "Fright Nights",
    "2273": "Q&A",
    "2275": "Met Opera",
    "2271": "New York Asian Film Festival",
    "2270": "Kids Summer Series",
    "2215": "Live Event",
    "2315": "Special Event",
}
FORMAT_BADGES = {"2217": "70mm", "2211": "imax"}
NOTE_BADGES = {"2311": "Open captions", "2314": "English subtitles", "2316": "Sensory-friendly screening", "2219": "Pay what you can"}
FREE_BADGE = "2218"
PRIVATE_BADGES = {"2668", "2909"}   # Private Movie Party, a test badge
_SPORTS_RE = re.compile(r"^(?:UFC|WWE|AEW|NFL|NBA|MLB|NHL|PBC|Boxing)\b", re.I)
_ENCORE_RE = re.compile(r"\s*(?::\s*|\(\s*)encore\s*\)?\s*$", re.I)
_SMALL_WORDS = {"a", "an", "and", "as", "at", "but", "by", "for", "in", "of", "on", "or", "the", "to", "vs", "vs.", "with"}


def tidy_title(title: str) -> tuple[str, bool]:
    """LOOK capitalizes every word and marks re-runs with an ': Encore' suffix:
    'Heart Of The Beast' → 'Heart of the Beast'; 'Avengers Endgame: Encore' →
    ('Avengers Endgame', True). Small words stay capitalized first, last and after a colon."""
    encore = bool(_ENCORE_RE.search(title))
    title = _ENCORE_RE.sub("", title).strip()
    words = title.split(" ")
    for i, w in enumerate(words):
        if 0 < i < len(words) - 1 and w.lower() in _SMALL_WORDS and w[:1].isupper() and not words[i - 1].endswith((":", "-", "–")):
            words[i] = w.lower()
    return " ".join(words), encore

QUERY = """query ($date: String, $siteIds: [ID]) {
  showingsForDate(date: $date, siteIds: $siteIds) {
    data {
      id time published private seatsRemaining showingBadgeIds
      movie { id name urlSlug directedBy duration titleClassId tmdbId }
    }
  }
}"""


def headers_for(site_id: str) -> dict[str, str]:
    return {
        "User-Agent": USER_AGENT, "Accept": "application/json", "Content-Type": "application/json",
        "Origin": SITE, "Referer": f"{SITE}/",
        # without these two the API answers "You do not have permission"
        "site-id": site_id, "circuit-id": CIRCUIT_ID, "client-type": "consumer",
    }


def post_day(site_id: str, day: str, *, attempts: int = ATTEMPTS, sleep=time.sleep) -> dict:
    """One day of one site's showings, retrying transient failures like shared.http.get."""
    body = {"query": QUERY, "variables": {"date": day, "siteIds": [site_id]}}
    for attempt in range(1, attempts + 1):
        try:
            resp = requests.post(GRAPHQL, json=body, headers=headers_for(site_id), timeout=TIMEOUT)
            resp.raise_for_status()
            data = resp.json()
            if data.get("errors"):
                raise RuntimeError(f"look: GraphQL error for site {site_id} on {day}: {data['errors'][0].get('message')}")
            return data
        except Exception as e:  # noqa: BLE001 — decided by is_transient
            if attempt == attempts or not is_transient(e):
                raise
            delay = 2 ** attempt + random.uniform(0, 1)
            log.warning("look: site %s %s failed (%s); retrying in %.0fs", site_id, day, e, delay)
            sleep(delay)
    raise AssertionError("unreachable")


def parse_day(data: dict, site_id: str) -> list[RawCandidate]:
    showings = (((data.get("data") or {}).get("showingsForDate") or {}).get("data")) or []
    out: list[RawCandidate] = []
    for s in showings:
        m = s.get("movie") or {}
        out.append({
            "site_id": site_id,
            "showing_id": str(s.get("id")),
            "time": s.get("time"),
            "published": s.get("published", True),
            "private": s.get("private", False),
            "seats_remaining": s.get("seatsRemaining"),
            "badges": [str(b) for b in s.get("showingBadgeIds") or [] if b is not None],
            "title": m.get("name") or "",
            "url_slug": m.get("urlSlug"),
            "title_class": str(m.get("titleClassId") or ""),
            "director": m.get("directedBy"),
            "runtime": m.get("duration"),
            "tmdb_id": m.get("tmdbId"),
        })
    return out


class LookSource(SourceBase):
    source_key = "look"
    schedule = "57 8 * * *"
    lists_full_schedule = True   # every day of the window is fetched; a failed day fails the run

    def fetch(self) -> list[RawCandidate]:
        today = datetime.now(ET).date()
        out: list[RawCandidate] = []
        for site_id, (slug, _) in SITES.items():
            count = 0
            for i in range(DAYS_AHEAD):
                rows = parse_day(post_day(site_id, (today + timedelta(days=i)).isoformat()), site_id)
                count += len(rows)
                out.extend(rows)
            log.info("look: %s → %d showings over %d days", slug, count, DAYS_AHEAD)
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        theater, path = SITES.get(raw.get("site_id") or "", (None, None))
        title, encore = tidy_title(clean_text(raw.get("title")) or "")
        title, year = split_title_year(title)
        badges = set(raw.get("badges") or [])
        if (not theater or not title or not raw.get("time") or raw.get("private") or raw.get("published") is False
                or raw.get("title_class") in SKIP_CLASSES or badges & PRIVATE_BADGES or _SPORTS_RE.match(title)):
            return []
        try:
            local = dparser.isoparse(raw["time"]).astimezone(ET)
        except (ValueError, TypeError):
            return []
        series = SERIES_CLASSES.get(raw.get("title_class") or "") or next(
            (SERIES_BADGES[b] for b in sorted(badges) if b in SERIES_BADGES), None)
        fmt = next((FORMAT_BADGES[b] for b in sorted(badges) if b in FORMAT_BADGES), None) or detect_format(title)
        runtime = raw.get("runtime") if isinstance(raw.get("runtime"), int) and raw["runtime"] > 0 else None
        notes = (["Encore screening"] if encore else []) + [NOTE_BADGES[b] for b in sorted(badges) if b in NOTE_BADGES]
        cost = "Free" if FREE_BADGE in badges else ("Sold out" if raw.get("seats_remaining") == 0 else None)
        slug = raw.get("url_slug")
        payload = {
            "title": title,
            "film_year": year,
            "director": clean_text(raw.get("director")),
            "runtime_min": runtime,
            "format": fmt,
            "series": series,
            "description": ". ".join(notes) or None,
            "poster_url": None,
            # LOOK's own TMDB id: enrichment takes year, poster and director from it
            "tmdb_id": int(raw["tmdb_id"]) if str(raw.get("tmdb_id") or "").isdigit() else None,
            "start_at": local.isoformat(),
            "end_at": (local + timedelta(minutes=runtime)).isoformat() if runtime else None,
            "theater": theater,
            "url": f"{SITE}/{path}/movie/{slug}" if slug else f"{SITE}/{path}/home",
            "cost_text": cost,
            "source_url": f"{SITE}/{path}/home",
        }
        return [{"external_id": stable_id(theater, raw.get("showing_id")), "payload": payload}]


if __name__ == "__main__":
    main_for(LookSource)

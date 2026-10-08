"""Suns Cinema (Mount Pleasant, DC).

The site runs on the Filmbot/Nightjar WordPress platform, which exposes an
unauthenticated listings endpoint with every upcoming showtime (local-time
YYYYMMDDHHMMSS stamps) joined to a small movies array carrying year and
runtime. Director and the film page come from /nj/v1/show/<movie_id>, fetched
once per film.
"""
from __future__ import annotations
import logging
from datetime import datetime, timedelta
import pytz
import requests
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, smart_title, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT

log = logging.getLogger(__name__)

SITE = "https://sunscinema.com"
LISTINGS_URL = f"{SITE}/wp-json/nj/v1/showtime/listings"
SHOW_URL = f"{SITE}/wp-json/nj/v1/show/{{movie_id}}"
THEATER = "suns-cinema"
ET = pytz.timezone("America/New_York")


def _int(v) -> int | None:
    try:
        return int(str(v).strip()) or None
    except (TypeError, ValueError):
        return None


def parse_listings(data: dict, shows: dict[int, dict] | None = None) -> list[RawCandidate]:
    """Join listings.showtimes to listings.movies (+ optional per-film show records)."""
    movies = {m["movie_id"]: m for m in data.get("movies") or [] if "movie_id" in m}
    shows = shows or {}
    out: list[RawCandidate] = []
    for st in data.get("showtimes") or []:
        movie = movies.get(st.get("movie_id"))
        if not movie or not st.get("datetime"):
            continue
        show = shows.get(st["movie_id"], {})
        directors = [d.get("name") for d in (show.get("director") or []) if isinstance(d, dict) and d.get("name")]
        excerpt = show.get("excerpt") or {}
        out.append({
            "movie_id": st["movie_id"],
            "title": movie.get("movie_name") or "",
            "release_year": _int(movie.get("release_year")),
            "runtime": _int(movie.get("runtime")),
            "qualifier": st.get("qualifier") or "",
            "datetime": st["datetime"],
            "purchase_url": st.get("purchase_url"),
            "director": ", ".join(directors) or None,
            "format": show.get("_format") or None,
            "link": show.get("link"),
            "description": clean_text(excerpt.get("rendered") if isinstance(excerpt, dict) else None),
            "still": show.get("_movie_still") or None,
            "tmdb_id": _int(show.get("_tmdb_id")),
        })
    return out


class SunsSource(SourceBase):
    source_key = "suns"
    schedule = "5 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        headers = {"User-Agent": USER_AGENT}
        resp = requests.get(LISTINGS_URL, headers=headers, timeout=TIMEOUT)
        resp.raise_for_status()
        data = resp.json()
        shows: dict[int, dict] = {}
        for movie_id in sorted({m["movie_id"] for m in data.get("movies") or [] if "movie_id" in m}):
            try:
                r = requests.get(SHOW_URL.format(movie_id=movie_id), headers=headers, timeout=TIMEOUT)
                if r.ok:
                    shows[movie_id] = r.json()
            except requests.RequestException as e:
                log.warning("suns: show %s failed: %s", movie_id, e)
        items = parse_listings(data, shows)
        log.info("suns: %d showtimes across %d films", len(items), len(shows))
        return items

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        title = (raw.get("title") or "").strip()
        if not title:
            return []
        if title.isupper():
            title = smart_title(title)
        try:
            local = ET.localize(datetime.strptime(raw["datetime"], "%Y%m%d%H%M%S"))
        except ValueError:
            return []
        runtime = raw.get("runtime")
        fmt = detect_format(raw.get("qualifier"), raw.get("format"))
        payload = {
            "title": title,
            "film_year": raw.get("release_year"),
            "director": raw.get("director"),
            "runtime_min": runtime,
            "format": fmt,
            "series": None,
            "description": raw.get("description"),
            "poster_url": raw.get("still"),
            "tmdb_id": raw.get("tmdb_id"),
            "start_at": local.isoformat(),
            "end_at": (local + timedelta(minutes=runtime)).isoformat() if runtime else None,
            "theater": THEATER,
            "url": raw.get("purchase_url") or raw.get("link") or SITE,
            "cost_text": None,
            "source_url": LISTINGS_URL,
        }
        return [{"external_id": stable_id(THEATER, raw["movie_id"], raw["datetime"]), "payload": payload}]


if __name__ == "__main__":
    main_for(SunsSource)

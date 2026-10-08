"""Landmark Theatres in the DC area (Atlantic Plumbing in Shaw, Bethesda Row).

The Gatsby site fetches showtimes client-side from a JSON API keyed by
theater code; movie titles live in a static query file whose path carries the
day's build date (read from any page's script URLs), and film series come
from a second static query that lists each series' theaters and movies.
Landmark's data has no year or director, so those are left to enrichment.
E Street Cinema (X06OA) is no longer present in Landmark's data.
"""
from __future__ import annotations
import json
import logging
import re
from datetime import date, datetime, timedelta
import pytz
import requests
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, split_title_year, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT

log = logging.getLogger(__name__)

SITE = "https://www.landmarktheatres.com"
SCHEDULE_URL = f"{SITE}/api/gatsby-source-boxofficeapi/schedule"
MOVIES_QUERY = "public/page-data/sq/d/3836549025.json"
EVENTS_QUERY = "public/page-data/sq/d/3362424247.json"
ET = pytz.timezone("America/New_York")
DAYS_AHEAD = 45

# Landmark theater code → theaters.yaml slug and the page used to discover the build
THEATERS = {
    "X0WLT": ("atlantic-plumbing", "/theaters/x0wlt-landmark-atlantic-plumbing-cinema"),
    "X06C1": ("bethesda-row", "/theaters/x06c1-landmark-bethesda-row-cinema"),
}
_BUILD_RE = re.compile(r"(https://cms-assets\.webediamovies\.pro/prod/landmarktheatres/\d{4}-\d{2}-\d{2}/)")
TAG_FORMATS = {"Format.Projection.35mm": "35mm", "Format.Projection.70mm": "70mm", "Format.Projection.Digital": "digital"}


def build_prefix(html: str) -> str | None:
    """Most recent cms-assets build prefix referenced by a page."""
    found = sorted(set(_BUILD_RE.findall(html)))
    return found[-1] if found else None


def movie_index(movies_json: dict) -> dict[str, dict]:
    nodes = ((movies_json.get("data") or {}).get("allMovie") or {}).get("nodes") or []
    return {str(n["id"]): n for n in nodes if n.get("id")}


def series_index(events_json: dict) -> dict[tuple[str, str], str]:
    """(theater code, movie id) → series title."""
    out: dict[tuple[str, str], str] = {}
    nodes = ((events_json.get("data") or {}).get("allEvent") or {}).get("nodes") or []
    for ev in nodes:
        if (ev.get("type") or "").lower() != "film series":
            continue
        theaters = [t.get("id") for t in ev.get("theaters") or [] if t.get("id")]
        for rm in ev.get("relatedMovies") or []:
            mid = str((rm.get("movie") or {}).get("id") or "")
            for th in theaters:
                if mid:
                    out[(th, mid)] = ev.get("title")
    return out


def parse_schedule(schedule_json: dict, theater_code: str, movies: dict[str, dict], series: dict[tuple[str, str], str] | None = None) -> list[RawCandidate]:
    series = series or {}
    out: list[RawCandidate] = []
    sched = ((schedule_json.get(theater_code) or {}).get("schedule")) or {}
    for movie_id, days in sched.items():
        movie = movies.get(str(movie_id))
        if not movie:
            log.debug("landmark: no title for movie %s at %s", movie_id, theater_code)
            continue
        for _day, shows in (days or {}).items():
            for show in shows or []:
                if show.get("isExpired") or not show.get("startsAt"):
                    continue
                tickets = None
                for t in ((show.get("data") or {}).get("ticketing") or []):
                    if t.get("provider") == "default" and t.get("urls"):
                        tickets = t["urls"][0]
                        break
                out.append({
                    "theater_code": theater_code,
                    "movie_id": str(movie_id),
                    "title": movie.get("title") or "",
                    "poster": movie.get("poster"),
                    "path": movie.get("path"),
                    "runtime": movie.get("runtime"),
                    "release": movie.get("release"),
                    "direction": movie.get("direction"),
                    "starts_at": show["startsAt"],
                    "tags": show.get("tags") or [],
                    "screen": (show.get("screen") or {}).get("name"),
                    "tickets": tickets,
                    "series": series.get((theater_code, str(movie_id))),
                    "show_id": show.get("id"),
                })
    return out


class LandmarkSource(SourceBase):
    source_key = "landmark"
    schedule = "45 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        headers = {"User-Agent": USER_AGENT}
        first_code, (_, page_path) = next(iter(THEATERS.items()))
        page = requests.get(f"{SITE}{page_path}/", headers=headers, timeout=TIMEOUT)
        page.raise_for_status()
        prefix = build_prefix(page.text)
        if not prefix:
            raise RuntimeError("landmark: could not find the cms-assets build prefix on the theater page")
        movies = movie_index(requests.get(prefix + MOVIES_QUERY, headers=headers, timeout=TIMEOUT).json())
        try:
            series = series_index(requests.get(prefix + EVENTS_QUERY, headers=headers, timeout=TIMEOUT).json())
        except (requests.RequestException, ValueError) as e:
            log.warning("landmark: series query failed (%s); continuing without series", e)
            series = {}
        today = datetime.now(ET).date()
        out: list[RawCandidate] = []
        for code in THEATERS:
            params = {
                # the API answers 500 to JSON with whitespace, so keep it compact
                "theaters": json.dumps({"id": code, "timeZone": "America/New_York"}, separators=(",", ":")),
                "from": today.isoformat(),
                "to": (today + timedelta(days=DAYS_AHEAD)).isoformat(),
            }
            resp = requests.get(SCHEDULE_URL, params=params, headers=headers, timeout=TIMEOUT)
            if not resp.ok or resp.text.strip() in ("", "null"):
                log.warning("landmark: no schedule for %s (HTTP %s)", code, resp.status_code)
                continue
            items = parse_schedule(resp.json(), code, movies, series)
            log.info("landmark: %s → %d showtimes", code, len(items))
            out.extend(items)
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        slug = THEATERS.get(raw.get("theater_code") or "", (None, None))[0]
        title, year = split_title_year(raw.get("title") or "")
        if not slug or not title:
            return []
        try:
            local = ET.localize(datetime.strptime(raw["starts_at"][:19], "%Y-%m-%dT%H:%M:%S"))
        except (ValueError, KeyError):
            return []
        tags = raw.get("tags") or []
        fmt = next((TAG_FORMATS[t] for t in tags if t in TAG_FORMATS), None) or detect_format(title)
        notes = []
        if "Showtime.Accessibility.OpenCaption" in tags:
            notes.append("Open captions")
        runtime = raw.get("runtime") if isinstance(raw.get("runtime"), int) else None
        release = raw.get("release") or ""
        payload = {
            "title": title,
            "film_year": year or (int(release[:4]) if str(release)[:4].isdigit() else None),
            "director": clean_text(raw.get("direction")) if isinstance(raw.get("direction"), str) else None,
            "runtime_min": runtime,
            "format": fmt,
            "series": raw.get("series"),
            "description": ". ".join(notes) or None,
            "poster_url": raw.get("poster"),
            "start_at": local.isoformat(),
            "end_at": (local + timedelta(minutes=runtime)).isoformat() if runtime else None,
            "theater": slug,
            "url": raw.get("tickets") or (f"{SITE}{raw['path']}" if raw.get("path") else SITE),
            "cost_text": None,
            "source_url": SITE + THEATERS[raw["theater_code"]][1],
        }
        return [{"external_id": stable_id(slug, raw["movie_id"], raw["starts_at"]), "payload": payload}]


if __name__ == "__main__":
    main_for(LandmarkSource)

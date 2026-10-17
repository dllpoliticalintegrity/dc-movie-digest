"""Alamo Drafthouse, DC metro market (Bryant Street NE and Crystal City).

Alamo's public "mother" API returns the whole market schedule as JSON:
`sessions[]` (one per showtime, local + UTC times, cinema id, format slug)
joined to `presentations[]` by slug (title, poster, collection/series such as
"Terror Tuesday" or "Weird Wednesday"). Runtime, release year and directors
come from the per-presentation endpoint, fetched once per presentation.
"""
from __future__ import annotations
import logging
import re
from datetime import datetime, timedelta
from dateutil import parser as dparser
import pytz
import requests
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, split_title_year, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT

log = logging.getLogger(__name__)

SITE = "https://drafthouse.com"
MARKET = "dc-metro-area"
SCHEDULE_URL = f"{SITE}/s/mother/v2/schedule/market/{MARKET}"
PRESENTATION_URL = f"{SITE}/s/mother/v2/schedule/presentation/{MARKET}/{{slug}}"
ET = pytz.timezone("America/New_York")

# Alamo cinema id → theaters.yaml slug
CINEMAS = {"1101": "alamo-dc", "1102": "alamo-crystal-city"}
FORMAT_SLUGS = {"35mm": "35mm", "70mm": "70mm", "16mm": "16mm", "2d-digital": "digital", "the-big-show": "digital", "open-caption": "digital"}
_SERIES_PREFIX_RE = re.compile(r"^(terror tuesday|weird wednesday|epic sunday|film club|sad girl cinema club|queer film theory 101|movie party|champagne cinema|graveyard shift)\s*[:\-–]\s*", re.I)


def parse_schedule(data: dict, details: dict[str, dict] | None = None) -> list[RawCandidate]:
    d = data.get("data") or data
    presentations = {p["slug"]: p for p in d.get("presentations") or [] if p.get("slug")}
    details = details or {}
    out: list[RawCandidate] = []
    for s in d.get("sessions") or []:
        if s.get("isHidden") or str(s.get("cinemaId")) not in CINEMAS:
            continue
        if s.get("status") in ("CANCELLED", "CANCELED"):
            continue
        p = presentations.get(s.get("presentationSlug"))
        if not p or p.get("isHidden"):
            continue
        show = p.get("show") or {}
        det = (details.get(p["slug"]) or {}).get("data", details.get(p["slug"]) or {})
        det_show = (det.get("presentation") or {}).get("show") or {}
        super_title = (p.get("superTitle") or {}).get("superTitle")
        posters = show.get("posterImages") or []
        release = det_show.get("nationalReleaseDateUtc") or ""
        out.append({
            "cinema_id": str(s["cinemaId"]),
            "session_id": str(s.get("sessionId")),
            "slug": p["slug"],
            "title": show.get("title") or "",
            "show_time_clt": s.get("showTimeClt"),
            "show_time_utc": s.get("showTimeUtc"),
            "format_slug": s.get("formatSlug"),
            "session_attributes": s.get("sessionAttributeSlugs") or [],
            "series": super_title,
            "collection": p.get("primaryCollectionSlug"),
            "first_run": "first-run" in (p.get("presentationAttributeSlugs") or []),
            "poster": posters[0].get("uri") if posters else None,
            "runtime": det_show.get("runtimeMinutes"),
            "release_year": int(release[:4]) if release[:4].isdigit() else None,
            "directors": [x.get("name") if isinstance(x, dict) else x for x in (det_show.get("directors") or [])],
            "description": clean_text(det_show.get("description") or show.get("headline")),
            "status": s.get("status"),
        })
    return out


class AlamoSource(SourceBase):
    source_key = "alamo"
    schedule = "25 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
        resp = requests.get(SCHEDULE_URL, headers=headers, timeout=TIMEOUT)
        resp.raise_for_status()
        data = resp.json()
        d = data.get("data") or data
        wanted = {s.get("presentationSlug") for s in d.get("sessions") or [] if str(s.get("cinemaId")) in CINEMAS}
        details: dict[str, dict] = {}
        for slug in sorted(x for x in wanted if x):
            try:
                r = requests.get(PRESENTATION_URL.format(slug=slug), headers=headers, timeout=TIMEOUT)
                if r.ok:
                    details[slug] = r.json()
            except requests.RequestException as e:
                log.warning("alamo: presentation %s failed: %s", slug, e)
        items = parse_schedule(data, details)
        log.info("alamo: %d sessions across %d presentations", len(items), len(wanted))
        return items

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        title_raw = (raw.get("title") or "").strip()
        theater = CINEMAS.get(raw.get("cinema_id") or "")
        if not title_raw or not theater or not raw.get("show_time_clt"):
            return []
        try:
            local = ET.localize(datetime.strptime(raw["show_time_clt"][:19], "%Y-%m-%dT%H:%M:%S"))
        except ValueError:
            return []
        title, year = split_title_year(_SERIES_PREFIX_RE.sub("", title_raw))
        fmt = FORMAT_SLUGS.get(raw.get("format_slug") or "") or detect_format(title_raw, *(raw.get("session_attributes") or []))
        runtime = raw.get("runtime")
        directors = [x for x in raw.get("directors") or [] if x]
        cost = "Sold out" if raw.get("status") == "SOLDOUT" else None
        payload = {
            "title": title,
            "film_year": raw.get("release_year") or year,
            "director": ", ".join(directors) or None,
            "runtime_min": runtime,
            "format": fmt,
            "series": raw.get("series"),
            "description": raw.get("description"),
            "poster_url": raw.get("poster"),
            "start_at": local.isoformat(),
            "end_at": (local + timedelta(minutes=runtime)).isoformat() if runtime else None,
            "theater": theater,
            "url": f"{SITE}/show/{raw['slug']}",   # drafthouse.com dropped the market prefix; /dc/show/… now 404s
            "cost_text": cost,
            "source_url": SCHEDULE_URL,
        }
        return [{"external_id": stable_id(theater, raw["session_id"]), "payload": payload}]


if __name__ == "__main__":
    main_for(AlamoSource)

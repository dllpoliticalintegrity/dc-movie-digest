"""4EYE Film Center, the nonprofit art house at the Revada Arts Center in Southwest DC.

4eyefilmcenter.org is WordPress (whose robots.txt keeps crawlers off its
REST API); its tickets are sold through EvolvArts at patron.4eyefilmcenter.org,
which allows crawling. The ticketing catalog page is a Next.js app that embeds
every upcoming screening as a record in its flight data (`self.__next_f.push`):
title, local timestamp and time zone, a stable id per showing, the id of the
showing's ticket page, description, tags, poster and a sold-out flag.
"""
from __future__ import annotations
import html as html_mod
import json
import logging
import re
from datetime import datetime
import pytz
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, smart_title, split_title_year, stable_id
from scripts.shared import http

log = logging.getLogger(__name__)

SITE = "https://4eyefilmcenter.org"
TICKETING = "https://patron.4eyefilmcenter.org/ticketing/4eye"
CATALOG_URL = f"{TICKETING}/catalog/events"
THEATER = "4eye-film-center"
_FLIGHT_RE = re.compile(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)</script>', re.S)


def parse_catalog(page: str) -> list[RawCandidate]:
    """Every showing record in the catalog page's embedded data, one per datetime_id."""
    flight = "".join(json.loads(f'"{chunk}"') for chunk in _FLIGHT_RE.findall(page))
    decoder = json.JSONDecoder()
    seen: dict[str, RawCandidate] = {}
    for m in re.finditer(r'\{"concert_id":', flight):
        try:
            obj, _ = decoder.raw_decode(flight, m.start())
        except ValueError:
            continue
        if isinstance(obj, dict) and obj.get("datetime_id") and obj.get("timestamp") and not obj.get("is_addon"):
            seen.setdefault(obj["datetime_id"], obj)
    return sorted(seen.values(), key=lambda e: e["timestamp"])


class FourEyeSource(SourceBase):
    source_key = "4eye"
    schedule = "58 8 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        resp = http.get(CATALOG_URL)
        page = resp.text
        items = parse_catalog(page)
        if not items:
            # An empty page and a page whose format changed look the same here:
            # keep what is already listed rather than prune it.
            self.lists_full_schedule = False
            title = re.search(r"<title>([^<]*)", page)
            log.warning("4eye: no screenings found in the ticketing catalog (HTTP %s, %d bytes, %d data chunks, title %r, server %r)",
                        resp.status_code, len(page), len(_FLIGHT_RE.findall(page)), title.group(1) if title else None,
                        resp.headers.get("server"))
        log.info("4eye: %d screenings", len(items))
        return items

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        # the catalog spells one title with both ' and ’ ("All the President’s Men")
        name = (clean_text(html_mod.unescape(raw.get("name") or "")) or "").replace("’", "'")
        if not name:
            return []
        title, year = split_title_year(name)
        if title.isupper():
            title = smart_title(title)
        try:
            tz = pytz.timezone(raw.get("timezone") or "America/New_York")
            local = tz.localize(datetime.strptime(raw["timestamp"][:16], "%Y-%m-%dT%H:%M"))
        except (KeyError, ValueError, pytz.UnknownTimeZoneError):
            return []
        tags = clean_text(raw.get("tags"))
        presenter = clean_text(raw.get("presenter"))
        ticket = raw.get("concert_datetime_ticket_spec_id")
        payload = {
            "title": title,
            "film_year": year,
            "director": None,
            "runtime_min": None,
            "format": detect_format(name, tags),
            "series": tags or None,
            "description": f"Presented by {presenter}" if presenter else None,
            "poster_url": raw.get("poster") or None,
            "start_at": local.isoformat(),
            "end_at": None,
            "theater": THEATER,
            "url": raw.get("external_url") or (f"{TICKETING}/{ticket}" if ticket else SITE),
            "cost_text": "Sold out" if raw.get("sold_out") else None,
            "source_url": CATALOG_URL,
        }
        return [{"external_id": stable_id(THEATER, raw["datetime_id"]), "payload": payload}]


if __name__ == "__main__":
    main_for(FourEyeSource)

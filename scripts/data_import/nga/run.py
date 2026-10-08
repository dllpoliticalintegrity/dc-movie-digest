"""National Gallery of Art film program (East Building Auditorium, free).

The calendar is a server-rendered Drupal view; filtering on the "Films" event
type yields one `div.c-content-card[data-component=content-card]` per
screening with the title, ISO start/end `<time datetime>` values and a detail
link whose path carries the series slug and the occurrence (`?evd=`).

nga.gov fronts the site with a Cloudflare challenge that blocks some
datacenter networks (it answered 403 to every request from the probe used to
build this scraper); the run then logs a warning and stages nothing rather
than failing the whole ingest.
"""
from __future__ import annotations
import logging
import re
from datetime import datetime
from dateutil import parser as dparser
import pytz
import requests
from bs4 import BeautifulSoup
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, split_title_year, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT, warn_blocked

log = logging.getLogger(__name__)

SITE = "https://www.nga.gov"
CALENDAR_URL = f"{SITE}/calendar"
FILM_TYPE_ID = "103026"
THEATER = "nga"
ET = pytz.timezone("America/New_York")
MAX_PAGES = 6
_EVD_RE = re.compile(r"[?&]evd=(\d{12})")


def _series_from_path(path: str) -> str | None:
    """'/calendar/late-summer-early-widescreen/napoleon?evd=…' → 'Late Summer Early Widescreen'."""
    parts = [p for p in path.split("?")[0].split("/") if p]
    if len(parts) < 3 or parts[0] != "calendar":
        return None
    slug = parts[1]
    words = [w for w in slug.split("-") if w]
    return " ".join(w.capitalize() for w in words) or None


def parse_calendar(html: str) -> list[RawCandidate]:
    soup = BeautifulSoup(html, "html.parser")
    out: list[RawCandidate] = []
    for card in soup.select("div.c-content-card[data-component='content-card']"):
        eyebrow = card.select_one(".c-content-card__eyebrow")
        if not eyebrow or eyebrow.get_text(strip=True).lower() != "films":
            continue
        link = card.select_one("h3 a.c-content-card__link")
        if not link:
            continue
        title_el = link.select_one(".u-hover-card__title-line") or link
        title = clean_text(title_el.get_text(" ", strip=True))
        times = card.select("time.datetime[datetime]")
        if not title or not times:
            continue
        href = link.get("href", "")
        m = _EVD_RE.search(href)
        out.append({
            "title": title,
            "start": times[0]["datetime"],
            "end": times[1]["datetime"] if len(times) > 1 else None,
            "href": href,
            "occurrence": m.group(1) if m else None,
            "series": _series_from_path(href),
            "cta": clean_text(card.select_one(".c-content-card__cta").get_text(" ", strip=True)) if card.select_one(".c-content-card__cta") else None,
        })
    return out


class NGASource(SourceBase):
    source_key = "nga"
    schedule = "40 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        out: list[RawCandidate] = []
        session = requests.Session()
        session.headers.update({"User-Agent": USER_AGENT, "Accept": "text/html"})
        for page in range(MAX_PAGES):
            params = {f"type[{FILM_TYPE_ID}]": FILM_TYPE_ID, "page": page}
            resp = session.get(CALENDAR_URL, params=params, timeout=TIMEOUT)
            if resp.status_code in (403, 503) or "Just a moment" in resp.text[:2000]:
                warn_blocked(self.source_key, CALENDAR_URL, resp.status_code)
                return out
            resp.raise_for_status()
            items = parse_calendar(resp.text)
            if not items:
                break
            out.extend(items)
            if 'rel="next"' not in resp.text and "pager__item--next" not in resp.text:
                break
        log.info("nga: %d film screenings", len(out))
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        title, year = split_title_year(raw.get("title") or "")
        try:
            start = dparser.isoparse(raw["start"])
        except (ValueError, TypeError, KeyError):
            return []
        if start.tzinfo is None:
            start = ET.localize(start)
        if not title:
            return []
        end = None
        if raw.get("end"):
            try:
                e = dparser.isoparse(raw["end"])
                end = (ET.localize(e) if e.tzinfo is None else e).isoformat()
            except ValueError:
                end = None
        href = raw.get("href") or ""
        url = href if href.startswith("http") else f"{SITE}{href}"
        payload = {
            "title": title,
            "film_year": year,
            "director": None,
            "runtime_min": None,
            "format": detect_format(raw.get("title")),
            "series": raw.get("series"),
            "description": "East Building Auditorium." + (f" {raw['cta']}." if raw.get("cta") else ""),
            "start_at": start.isoformat(),
            "end_at": end,
            "theater": THEATER,
            "url": url,
            "cost_text": "Free",
            "source_url": CALENDAR_URL,
        }
        return [{"external_id": stable_id(THEATER, raw.get("occurrence") or start.isoformat(), href.split("?")[0]), "payload": payload}]


if __name__ == "__main__":
    main_for(NGASource)

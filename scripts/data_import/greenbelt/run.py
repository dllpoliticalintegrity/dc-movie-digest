"""Greenbelt Cinema (formerly Old Greenbelt Theatre), Greenbelt MD.

An Indy Cinema Systems single-page app, but every /movie/<slug>/ page is
prerendered with a JSON-LD Movie (director, release date, runtime) and a
plain "Showtimes" list of `<h2><a href=…/checkout/showing/<slug>/<id>>Month D,
h:mm am</a></h2>` links (no year: resolved to the next occurrence). Film pages
are discovered from the sitemap. Note that greenbelttheatre.org only forwards
over plain HTTP, so the canonical host is greenbeltcinema.org.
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
from scripts.shared.films import clean_text, split_title_year, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT

log = logging.getLogger(__name__)

SITE = "https://www.greenbeltcinema.org"
SITEMAP_URL = f"{SITE}/sitemap.xml"
THEATER = "old-greenbelt"
ET = pytz.timezone("America/New_York")
_MOVIE_URL_RE = re.compile(r"https?://(?:www\.)?greenbeltcinema\.org/movie/([^/]+)/?")
_SHOWING_ID_RE = re.compile(r"/checkout/showing/[^/]+/(\d+)")
_ISO_DUR_RE = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?")


def movie_urls_from_sitemap(xml: str) -> list[str]:
    urls = []
    for loc in re.findall(r"<loc>\s*([^<\s]+)\s*</loc>", xml):
        m = _MOVIE_URL_RE.match(loc)
        if m:
            urls.append(f"{SITE}/movie/{m.group(1)}/")
    return sorted(set(urls))


def _duration_minutes(iso: str | None) -> int | None:
    if not iso:
        return None
    m = _ISO_DUR_RE.fullmatch(iso.strip())
    if not m:
        return None
    total = int(m.group(1) or 0) * 60 + int(m.group(2) or 0)
    return total or None


def resolve_showtime(text: str, today: datetime) -> datetime | None:
    """'October 8, 5:20 pm' (no year) → the next such local datetime on/after a week ago."""
    try:
        naive = dparser.parse(text, default=datetime(today.year, 1, 1))
    except (ValueError, OverflowError):
        return None
    local = ET.localize(naive)
    if local.date() < today.date() - timedelta(days=7):
        local = ET.localize(naive.replace(year=naive.year + 1))
    return local


def parse_movie_page(html: str, url: str, today: datetime | None = None) -> list[RawCandidate]:
    today = today or datetime.now(ET)
    soup = BeautifulSoup(html, "html.parser")
    movie: dict = {}
    for script in soup.select("script[type='application/ld+json']"):
        try:
            data = json.loads(script.string or "")
        except json.JSONDecodeError:
            continue
        nodes = data if isinstance(data, list) else [data]
        for node in nodes:
            if isinstance(node, dict) and node.get("@type") == "Movie":
                movie = node
    title = (movie.get("name") or "").strip()
    if not title:
        t = soup.find("title")
        title = (t.get_text(strip=True).split("|")[-1].strip() if t else "")
    title, year = split_title_year(title)
    directors = [d.get("name") for d in (movie.get("director") or []) if isinstance(d, dict) and d.get("name")]
    if year is None:
        # the page slug carries the year for repertory titles ("the-searchers-1956");
        # JSON-LD dateCreated is the booking's release date, so a 1955 film says 2026
        m = re.search(r"/movie/[^/]*?-((?:19|20)\d{2})/?$", url)
        year = int(m.group(1)) if m else None
    runtime = _duration_minutes(movie.get("duration"))
    description = clean_text(movie.get("description"))
    out: list[RawCandidate] = []
    for a in soup.select("a[href*='/checkout/showing/']"):
        start = resolve_showtime(a.get_text(" ", strip=True), today)
        m = _SHOWING_ID_RE.search(a.get("href", ""))
        if not start or not m:
            continue
        out.append({
            "title": title, "year": year, "director": ", ".join(directors) or None, "runtime": runtime,
            "description": description, "start": start.isoformat(), "showing_id": m.group(1),
            "url": a["href"], "page_url": url,
        })
    return out


class GreenbeltSource(SourceBase):
    source_key = "greenbelt"
    schedule = "20 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        headers = {"User-Agent": USER_AGENT}
        resp = requests.get(SITEMAP_URL, headers=headers, timeout=TIMEOUT)
        resp.raise_for_status()
        out: list[RawCandidate] = []
        urls = movie_urls_from_sitemap(resp.text)
        for url in urls:
            try:
                page = requests.get(url, headers=headers, timeout=TIMEOUT)
                page.raise_for_status()
            except requests.RequestException as e:
                log.warning("greenbelt: %s failed: %s", url, e)
                continue
            out.extend(parse_movie_page(page.text, url))
        log.info("greenbelt: %d showtimes across %d film pages", len(out), len(urls))
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        if not raw.get("title"):
            return []
        start = dparser.isoparse(raw["start"])
        runtime = raw.get("runtime")
        payload = {
            "title": raw["title"],
            "film_year": raw.get("year"),
            "director": raw.get("director"),
            "runtime_min": runtime,
            "format": None,
            "series": None,
            "description": raw.get("description"),
            "start_at": start.isoformat(),
            "end_at": (start + timedelta(minutes=runtime)).isoformat() if runtime else None,
            "theater": THEATER,
            "url": raw.get("url") or raw.get("page_url") or SITE,
            "cost_text": None,
            "source_url": SITEMAP_URL,
        }
        return [{"external_id": stable_id(THEATER, raw["showing_id"]), "payload": payload}]


if __name__ == "__main__":
    main_for(GreenbeltSource)

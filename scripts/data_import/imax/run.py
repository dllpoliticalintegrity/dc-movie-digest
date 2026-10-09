"""Smithsonian IMAX theaters: Airbus (Udvar-Hazy Center) and Lockheed Martin (National Mall).

si.edu's theater pages and the Smithsonian's ticket seller both sit behind bot
challenges, and the Smithsonian events feed does not carry IMAX shows. The
BigScreen Cinema Guide (bigscreen.com) republishes both theaters' schedules as
plain HTML, one page per theater per day, so that is the source; links go to
the official si.edu theater pages for tickets. One request per theater-day,
with a pause between requests.

BigScreen time convention: a trailing "a" is AM, a bare time is PM, and 12:xx
is noon. The Samuel C. Johnson IMAX at Natural History closed in 2017.
"""
from __future__ import annotations
import logging
import re
import time
from datetime import date, datetime, timedelta
import pytz
import requests
from bs4 import BeautifulSoup
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, stable_id
from scripts.shared.fandango import clean_title
from scripts.shared.http import USER_AGENT, TIMEOUT, warn_blocked

log = logging.getLogger(__name__)

MARQUEE = "https://www.bigscreen.com/Marquee.php"
ET = pytz.timezone("America/New_York")
DAYS_AHEAD = 14
PAUSE_S = 1.0

# BigScreen theater id → (theaters.yaml slug, official ticket page)
THEATERS = {
    "9785": ("airbus-imax", "https://www.si.edu/theaters/airbus"),
    "1251": ("lockheed-martin-imax", "https://www.si.edu/theaters/lockheedmartin"),
}

_HEADING_RE = re.compile(r"Showtimes on \w+, (\w+ \d{1,2}, \d{4})")
_TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})(a?)$")
_RUNTIME_RE = re.compile(r"Running Time:\s*(\d*):(\d{2})")
_YEAR_RE = re.compile(r"^(\d{4})\b")


def to_24h(text: str) -> tuple[int, int] | None:
    m = _TIME_RE.match(text.strip().lower())
    if not m:
        return None
    hh, mm, am = int(m.group(1)), int(m.group(2)), m.group(3) == "a"
    if am:
        hh = 0 if hh == 12 else hh
    elif hh != 12:
        hh += 12
    return hh, mm


def parse_page(html: str, theater_id: str) -> list[RawCandidate]:
    soup = BeautifulSoup(html, "html.parser")
    heading = next((h for h in soup.find_all("h2") if _HEADING_RE.search(h.get_text())), None)
    if heading is None:
        return []
    day = datetime.strptime(_HEADING_RE.search(heading.get_text()).group(1), "%B %d, %Y").date()
    table = heading.find_next("table", class_="sched_box")
    if table is None:
        return []
    out: list[RawCandidate] = []
    category = None
    for tr in table.find_all("tr"):
        sub = tr.find(class_="category_subtitle")
        if sub:
            category = clean_text(sub.get_text())
            continue
        name = tr.find("a", class_="movieNameList")
        cell = tr.find("td", class_="col_showtimes")
        if not name or not cell:
            continue
        movie_id = re.search(r"movie=(\d+)", name.get("href") or "")
        movie_cell = tr.find("td", class_="col_movie")
        year = runtime = None
        for small in movie_cell.find_all("span", class_="small") if movie_cell else []:
            txt = small.get_text(" ", strip=True)
            if (m := _YEAR_RE.match(txt)):
                year = int(m.group(1))
            if (m := _RUNTIME_RE.search(txt)):
                runtime = int(m.group(1) or 0) * 60 + int(m.group(2))
        note_el = cell.find(class_="showcomment")
        note = clean_text(note_el.get_text()) if note_el else None
        if note_el:
            note_el.extract()
        for t in cell.get_text(" ").replace("\xa0", " ").split(","):
            hm = to_24h(t)
            if hm is None:
                continue
            out.append({
                "theater_id": theater_id,
                "movie_id": movie_id.group(1) if movie_id else None,
                "title": clean_text(name.get_text()) or "",
                "year": year,
                "runtime": runtime,
                "start_local": f"{day.isoformat()}T{hm[0]:02d}:{hm[1]:02d}",
                "note": note,
                "category": category,
            })
    return out


class IMAXSource(SourceBase):
    source_key = "imax"
    schedule = "0 10 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        today = datetime.now(ET).date()
        session = requests.Session()
        headers = {"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9"}
        out: list[RawCandidate] = []
        for theater_id, (slug, _) in THEATERS.items():
            rows = 0
            for offset in range(DAYS_AHEAD):
                day = today + timedelta(days=offset)
                params = {"theater": theater_id, "view": "sched", "showdate": day.isoformat(), "sort": "date"}
                resp = session.get(MARQUEE, params=params, headers=headers, timeout=TIMEOUT)
                if resp.status_code in (403, 429):
                    warn_blocked(self.source_key, resp.url, resp.status_code)
                    self.lists_full_schedule = False   # incomplete view: never prune on it
                    return out
                resp.raise_for_status()
                items = parse_page(resp.text, theater_id)
                rows += len(items)
                out.extend(items)
                time.sleep(PAUSE_S)
            log.info("imax: %s → %d showtimes", slug, rows)
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        slug, page = THEATERS.get(str(raw.get("theater_id")), (None, None))
        title, _, _ = clean_title(raw.get("title") or "")
        if not slug or not title:
            return []
        try:
            local = ET.localize(datetime.strptime(raw["start_local"], "%Y-%m-%dT%H:%M"))
        except (KeyError, ValueError):
            return []
        runtime = raw.get("runtime") or None
        note = raw.get("note") or ""
        notes = [n.strip() for n in note.split(";") if n.strip() and "imax" not in n.lower()]
        payload = {
            "title": title,
            "film_year": raw.get("year"),
            "director": None,
            "runtime_min": runtime,
            "format": "imax",
            "series": raw.get("category"),
            "description": clean_text(". ".join(notes)) if notes else None,
            "poster_url": None,
            "start_at": local.isoformat(),
            "end_at": (local + timedelta(minutes=runtime)).isoformat() if runtime else None,
            "theater": slug,
            "url": page,
            "cost_text": None,
            "source_url": page,
        }
        return [{"external_id": stable_id(slug, raw.get("movie_id") or title, raw["start_local"]), "payload": payload}]


if __name__ == "__main__":
    main_for(IMAXSource)

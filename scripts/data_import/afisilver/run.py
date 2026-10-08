"""AFI Silver Theatre (Silver Spring, MD).

The site is WordPress in front of Vista ticketing. There is no feed, but the
month calendar is served as an HTML fragment by admin-ajax (the same markup
the /calendar/ page renders), one `td.date_cell[date]` per day holding a
`div.single_movie` per film with a `p.movie_shows > a` per showtime. Vista
"session attribute" icons on a showtime carry the format (THIRTYFIVE = 35mm)
and other flags (FREE, GUEST …). Director, year, runtime and series come from
the film detail page, fetched once per film and cached for the run.
"""
from __future__ import annotations
import logging
import re
from datetime import date, datetime, timedelta
import pytz
import requests
from bs4 import BeautifulSoup
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, parse_runtime, smart_title, split_title_year, stable_id
from scripts.shared.http import USER_AGENT, TIMEOUT

log = logging.getLogger(__name__)

SITE = "https://silver.afi.com"
AJAX_URL = f"{SITE}/wp-admin/admin-ajax.php"
THEATER = "afi-silver"
ET = pytz.timezone("America/New_York")
MONTHS_AHEAD = 3

# Vista session attribute codes → projection format
ATTRIBUTE_FORMATS = {"THIRTYFIVE": "35mm", "SEVENTY": "70mm", "SIXTEEN": "16mm", "DCP": "dcp"}
ATTRIBUTE_NOTES = {
    "FREE": "Free", "GUEST INT": "Guest introduction", "GUEST ANS": "Q&A with guest",
    "MUSIC": "Live music", "OPEN CAPS": "Open captions", "SCC": "Open captions",
    "SENSE": "Sensory-friendly", "SILBABIES": "Silver Babies (infants welcome)", "DOUBLE": "Double feature",
}
_TIME_RE = re.compile(r"(\d{1,2}):(\d{2})\s*([ap])\.?m\.?", re.I)
_DETAIL_ID_RE = re.compile(r"/movies/detail/(\d+)")
# "DIR/SCR/PROD Nick Davis; PROD Jane Doe. U.S., 2025, color, 99 min. NOT RATED"
_CREDITS_RE = re.compile(r"\bDIR(?:/[A-Z]+)*\s+(?P<dir>[^;.]+?)(?:;|\.(?:\s|$))")
_COUNTRY_YEAR_RE = re.compile(r"(?P<country>[A-Z][A-Za-z.\-/ ]+?),\s*(?P<year>(?:19|20)\d{2}),.*?(?P<min>\d{2,3})\s*min", re.S)
_TITLE_FORMAT_RE = re.compile(r"\s+(?:in|on)\s+(35|70|16)\s?mm\b.*$", re.I)


def _parse_time(text: str) -> tuple[int, int] | None:
    m = _TIME_RE.search(text)
    if not m:
        return None
    hour, minute, ap = int(m.group(1)), int(m.group(2)), m.group(3).lower()
    if ap == "p" and hour < 12:
        hour += 12
    if ap == "a" and hour == 12:
        hour = 0
    return hour, minute


def clean_title(raw: str) -> tuple[str, int | None, str | None]:
    """'KEN RUSSELL'S THE DEVILS in 35mm' → ('Ken Russell's The Devils', None, '35mm');
    'JURASSIC PARK (1993)' → ('Jurassic Park', 1993, None)."""
    fmt = detect_format(raw) if _TITLE_FORMAT_RE.search(raw) else None
    t = _TITLE_FORMAT_RE.sub("", raw).strip()
    t, year = split_title_year(t)
    if t.isupper():
        t = smart_title(t)
    return t, year, fmt




def parse_calendar(html: str) -> list[RawCandidate]:
    """Month-grid fragment → one raw row per showtime (date, time, title, detail url, attribute codes)."""
    soup = BeautifulSoup(html, "html.parser")
    out: list[RawCandidate] = []
    for cell in soup.select("td.date_cell[date]"):
        day = cell.get("date")
        for movie in cell.select("div.single_movie"):
            link = movie.select_one("a.movie-detail")
            if not link:
                continue
            title_raw = link.get_text(" ", strip=True)
            detail_url = link.get("href", "").strip()
            m = _DETAIL_ID_RE.search(detail_url)
            film_id = m.group(1) if m else None
            hover = movie.find_next_sibling("div", class_="single_movie_hover")
            blurb = clean_text(hover.find("p").get_text(" ", strip=True)) if hover and hover.find("p") else None
            for show in movie.select("p.movie_shows > a"):
                span = show.find("span")
                hm = _parse_time(span.get_text(strip=True) if span else show.get_text(" ", strip=True))
                if not hm or not day:
                    continue
                attrs = [img.get("alt", "").strip().upper() for img in show.select("img[alt]")]
                out.append({
                    "date": day, "hour": hm[0], "minute": hm[1], "title_raw": title_raw,
                    "detail_url": detail_url, "film_id": film_id, "attributes": attrs, "blurb": blurb,
                })
    return out


def parse_detail(html: str) -> dict:
    """Film detail page → director / year / runtime / series / description."""
    soup = BeautifulSoup(html, "html.parser")
    info: dict = {}
    blurb = soup.select_one("p.blurb")
    text = blurb.get_text(" ", strip=True) if blurb else ""
    m = _CREDITS_RE.search(text)
    if m:
        info["director"] = clean_text(m.group("dir"))
    m = _COUNTRY_YEAR_RE.search(text)
    if m:
        info["film_year"] = int(m.group("year"))
        info["runtime_min"] = int(m.group("min"))
    rt = soup.select_one("p.RunTime")
    if rt and "runtime_min" not in info:
        info["runtime_min"] = parse_runtime(rt.get_text(" ", strip=True))
    series = soup.select_one("a[href*='/events/detail/']")
    if series:
        # the series name is the heading above the "View Series Page" link when present
        heading = series.find_previous(["h2", "h3", "h4"])
        name = heading.get_text(" ", strip=True) if heading else None
        if name and "showtime" not in name.lower() and len(name) < 80:
            info["series"] = name
        info["series_url"] = series.get("href")
    if text:
        # description = blurb minus the trailing credit line
        desc = re.split(r"\bDIR(?:/[A-Z]+)*\s", text)[0].strip()
        info["description"] = clean_text(desc)[:1000] if desc else None
    return info


class AFISilverSource(SourceBase):
    source_key = "afisilver"
    schedule = "0 9 * * *"
    lists_full_schedule = True

    def __init__(self) -> None:
        self._details: dict[str, dict] = {}

    def _months(self, today: date | None = None) -> list[tuple[int, int]]:
        today = today or datetime.now(ET).date()
        out = []
        y, m = today.year, today.month
        for _ in range(MONTHS_AHEAD):
            out.append((y, m))
            m += 1
            if m > 12:
                y, m = y + 1, 1
        return out

    def fetch(self) -> list[RawCandidate]:
        out: list[RawCandidate] = []
        session = requests.Session()
        session.headers.update({"User-Agent": USER_AGENT, "Referer": f"{SITE}/calendar/"})
        for year, month in self._months():
            try:
                resp = session.post(AJAX_URL, data={"action": "getCalender", "year": year, "month": month}, timeout=TIMEOUT)
                resp.raise_for_status()
            except requests.RequestException as e:
                log.warning("afisilver: calendar %d-%02d failed: %s", year, month, e)
                continue
            items = parse_calendar(resp.text)
            log.info("afisilver: %d-%02d → %d showtimes", year, month, len(items))
            out.extend(items)
        # one detail fetch per film, cached
        for film_id in sorted({i["film_id"] for i in out if i["film_id"]}):
            try:
                resp = session.get(f"{SITE}/movies/detail/{film_id}/", timeout=TIMEOUT)
                resp.raise_for_status()
                self._details[film_id] = parse_detail(resp.text)
            except requests.RequestException as e:
                log.warning("afisilver: detail %s failed: %s", film_id, e)
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        title, year, title_fmt = clean_title(raw["title_raw"])
        if not title:
            return []
        local = ET.localize(datetime.strptime(raw["date"], "%Y-%m-%d").replace(hour=raw["hour"], minute=raw["minute"]))
        detail = self._details.get(raw.get("film_id") or "", {})
        attrs = raw.get("attributes") or []
        fmt = next((ATTRIBUTE_FORMATS[a] for a in attrs if a in ATTRIBUTE_FORMATS), None) or title_fmt
        notes = [ATTRIBUTE_NOTES[a] for a in attrs if a in ATTRIBUTE_NOTES]
        cost = "Free" if "FREE" in attrs else None
        description = detail.get("description") or raw.get("blurb")
        if notes:
            description = (" · ".join(notes) + ". " + (description or "")).strip()
        external_id = stable_id(THEATER, raw.get("film_id") or title, local.isoformat())
        payload = {
            "title": title,
            "film_year": detail.get("film_year") or year,
            "director": detail.get("director"),
            "runtime_min": detail.get("runtime_min"),
            "format": fmt,
            "series": detail.get("series"),
            "description": description,
            "start_at": local.isoformat(),
            "end_at": (local + timedelta(minutes=detail["runtime_min"])).isoformat() if detail.get("runtime_min") else None,
            "theater": THEATER,
            "url": raw.get("detail_url") or SITE,
            "cost_text": cost,
            "source_url": f"{SITE}/calendar/",
        }
        return [{"external_id": external_id, "payload": payload}]


if __name__ == "__main__":
    main_for(AFISilverSource)

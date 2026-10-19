"""Angelika Film Centers around DC (Mosaic District in Fairfax, the Union Market pop-up).

angelikafilmcenter.com is a React app over Reading International's API at
production-api.readingcinemas.com. Every call but one needs a bearer token,
and that one (`/settings/6`, the US site's settings) hands the token out, so
each run starts there. Then, per cinema:

  - one `films?status=getShows&flag=initial` call: today's films plus the
    "coming soon" list, the only place the film's `signaturePrograming`
    (Angelika's series: "Classics in Black & White", "Hitchcocktober", …) appears;
  - one light `films?status=nowShowing&selectedDate=YYYY-MM-DD` call per day
    of the window, with that day's showtimes.

Titles arrive in capitals ("THE LIGHTHOUSE (2019)", "LA BOLA NEGRA in 35MM",
"WILD AT HEART (NEW RESTORATION)"): the year, the print and the note come out
of the title, and the rest is title-cased.
"""
from __future__ import annotations
import logging
import re
from datetime import datetime, timedelta
import pytz
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, detect_format, smart_title, split_title_year, stable_id
from scripts.shared import http

log = logging.getLogger(__name__)

SITE = "https://angelikafilmcenter.com"
API = "https://production-api.readingcinemas.com"
COUNTRY = 6            # Reading's id for the US Angelika site
ET = pytz.timezone("America/New_York")
DAYS_AHEAD = 42        # Angelika books its series about six weeks out

# Reading cinema id → (theaters.yaml slug, path segment on angelikafilmcenter.com)
CINEMAS = {
    "0000000006": ("angelika-mosaic", "mosaic"),
    "0000000007": ("angelika-union-market", "dc"),
}
# Show types worth a note; "Standard" and "Colossal Screen" (the big auditorium) are not.
SHOWTYPE_NOTES = {
    "open captions": "Open captions",
    "english subtitles": "English subtitles",
    "virtual q&a": "Virtual Q&A",
    "q&a to follow the screening": "Q&A after the screening",
    "crybaby matinee": "Crybaby matinee",
    "sensory friendly screening": "Sensory-friendly screening",
}
_PRINT_RE = re.compile(r"\s+(?:in|on)\s+(?:35|70|16)\s?mm\b", re.I)
_PAREN_NOTE_RE = re.compile(r"\s*\((?P<note>[^()]*[A-Za-z][^()]*)\)\s*$")
_NO_DIRECTOR = {"tbd", "tba", "n/a", "na", "-", "unknown", "various"}
_REISSUE_NOTE_RE = re.compile(r"restor|anniversar|remaster|re-?release|director'?s cut|\b4k\b", re.I)


def api_headers(token: str | None = None) -> dict[str, str]:
    h = {"Accept": "application/json", "Origin": SITE, "Referer": f"{SITE}/"}
    if token:
        h["Authorization"] = f"Bearer {token}"
    return h


def movies_in(section: object) -> list[dict]:
    """The movie list of a response section, whichever wrapper it comes in."""
    if isinstance(section, dict):
        if "movies" in section:
            return section.get("movies") or []
        return movies_in(section.get("data"))
    return section if isinstance(section, list) else []


def series_index(initial: dict) -> dict[str, str]:
    """movieSlug → signature programming (series) name, from the `flag=initial`
    response. Films sit in several differently shaped lists there (nowShowing.movies,
    advanceTicket.advSessions / cmgSessions, comingSoon), so walk all of it."""
    out: dict[str, str] = {}

    def walk(node: object) -> None:
        if isinstance(node, dict):
            slug, sig = node.get("movieSlug"), clean_text(node.get("signaturePrograming"))
            if slug and sig:
                out.setdefault(slug, smart_title(sig) if sig.isupper() else sig)
            for v in node.values():
                if isinstance(v, (dict, list)):
                    walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(initial)
    return out


def parse_day(data: dict, cinema_id: str, series: dict[str, str]) -> list[RawCandidate]:
    """One raw row per showtime in a `status=nowShowing&selectedDate=…` response."""
    out: list[RawCandidate] = []
    for m in movies_in(data):
        for sd in m.get("showdates") or []:
            for st in sd.get("showtypes") or []:
                for t in st.get("showtimes") or []:
                    if not t.get("date_time") or t.get("enabled") is False:
                        continue
                    out.append({
                        "cinema_id": cinema_id,
                        "showtime_id": str(t.get("id")),
                        "movie_slug": m.get("movieSlug"),
                        "title": m.get("name") or "",
                        "series": series.get(m.get("movieSlug") or ""),
                        "date_time": t["date_time"],
                        "show_type": st.get("type") or t.get("type"),
                        "sold_out": bool(t.get("soldout")),
                        "director": m.get("director"),
                        "runtime": m.get("length"),
                        "synopsis": m.get("excerpt") or m.get("synopsis"),
                        "poster": m.get("poster_image") or m.get("film_image_medium_size"),
                        "release_date": m.get("release_date"),
                    })
    return out


def clean_title(raw: str) -> tuple[str, int | None, str | None, str | None]:
    """'LA BOLA NEGRA in 35MM' → ('La Bola Negra', None, '35mm', None);
    'WILD AT HEART (NEW RESTORATION)' → ('Wild at Heart', None, None, 'New restoration');
    'THE LIGHTHOUSE (2019)' → ('The Lighthouse', 2019, None, None)."""
    title = re.sub(r"\s+", " ", raw).strip()
    fmt = detect_format(title) if _PRINT_RE.search(title) else None
    title = _PRINT_RE.sub("", title).strip()
    title, year = split_title_year(title)
    note = None
    m = _PAREN_NOTE_RE.search(title)
    if m and year is None:
        note = m.group("note").strip()
        note = note[:1].upper() + note[1:].lower() if note.isupper() else note
        note = note.replace("q&a", "Q&A")
        title = title[:m.start()].strip()
        title, year = split_title_year(title)
    if title.isupper() or title.upper() == title:
        title = smart_title(title)
    return title, year, fmt, note


class AngelikaSource(SourceBase):
    source_key = "angelika"
    schedule = "55 8 * * *"
    lists_full_schedule = True   # every day of the window is fetched; a failed day fails the run

    def fetch(self) -> list[RawCandidate]:
        settings = http.get(f"{API}/settings/{COUNTRY}", headers=api_headers()).json()
        token = ((settings.get("data") or {}).get("settings") or {}).get("token")
        if not token:
            raise RuntimeError("angelika: the settings call returned no API token")
        headers = api_headers(token)
        today = datetime.now(ET).date()
        out: list[RawCandidate] = []
        for cinema_id, (slug, _) in CINEMAS.items():
            base = {"countryId": COUNTRY, "cinemaId": cinema_id}
            initial = http.get(f"{API}/films", headers=headers,
                               params={**base, "status": "getShows", "flag": "initial", "selectedDate": ""}).json()
            series = series_index(initial)
            count = 0
            for i in range(DAYS_AHEAD):
                day = (today + timedelta(days=i)).isoformat()
                data = http.get(f"{API}/films", headers=headers,
                                params={**base, "status": "nowShowing", "flag": "", "selectedDate": day}).json()
                rows = parse_day(data, cinema_id, series)
                count += len(rows)
                out.extend(rows)
            log.info("angelika: %s → %d showtimes over %d days", slug, count, DAYS_AHEAD)
        return out

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        theater, path = CINEMAS.get(raw.get("cinema_id") or "", (None, None))
        title, year, fmt, note = clean_title(raw.get("title") or "")
        if not theater or not title:
            return []
        try:
            # "2026-10-19T10:45:00-04": a local wall time with a bare-hour offset
            local = ET.localize(datetime.strptime(raw["date_time"][:19], "%Y-%m-%dT%H:%M:%S"))
        except (KeyError, ValueError):
            return []
        runtime = int(raw["runtime"]) if str(raw.get("runtime") or "").isdigit() and int(raw["runtime"]) > 0 else None
        type_note = SHOWTYPE_NOTES.get((raw.get("show_type") or "").strip().lower())
        if note and type_note and "Q&A" in note and "Q&A" in type_note:
            type_note = None   # "MEGALOPOLIS (LIVESTREAM Q&A)" shown as "Virtual Q&A": one note is enough
        notes = [n for n in (note, type_note) if n]
        # Angelika is marked `multiplex`, so only its reruns and events are listed by
        # default: its signature series, restorations and anniversary reissues, Q&As.
        series = raw.get("series")
        reissue = bool(note and _REISSUE_NOTE_RE.search(note))
        if not series and reissue:
            series = "Re-release"
        elif not series and any("Q&A" in n for n in notes):
            series = "Q&A"
        if year is None and not series:
            # A first-run booking. Angelika's release date is the booking's first day,
            # which for a new film is its year; without it a TMDB title search may
            # pick an older film of the same name ("The Cat in the Hat", 2003).
            release = str(raw.get("release_date") or "")
            year = int(release[:4]) if release[:4].isdigit() else None
        slug = raw.get("movie_slug")
        payload = {
            "title": title,
            "film_year": year,
            "director": None if (clean_text(raw.get("director")) or "").lower() in _NO_DIRECTOR else clean_text(raw.get("director")),
            "runtime_min": runtime,
            "format": fmt or detect_format(raw.get("show_type")),
            "series": series,
            "description": ". ".join(notes) or None,
            "poster_url": raw.get("poster") or None,
            "start_at": local.isoformat(),
            "end_at": (local + timedelta(minutes=runtime)).isoformat() if runtime else None,
            "theater": theater,
            "url": f"{SITE}/{path}/movies/details/{slug}" if slug else f"{SITE}/{path}",
            "cost_text": "Sold out" if raw.get("sold_out") else None,
            "source_url": f"{SITE}/{path}",
        }
        return [{"external_id": stable_id(theater, raw.get("showtime_id"), raw["date_time"]), "payload": payload}]


if __name__ == "__main__":
    main_for(AngelikaSource)

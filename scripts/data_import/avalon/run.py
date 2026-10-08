"""The Avalon Theatre (Chevy Chase DC).

Ticketing is Agile Ticketing, whose public JSON feed lists every show with its
showings, venue and film-info custom properties (Release Year, Director,
Cast …). StartDate is local Eastern time without an offset. Agile fronts some
URLs with an Incapsula bot check that answers 200 with an HTML page, so the
content type is verified before parsing.
"""
from __future__ import annotations
import logging
from datetime import datetime, timedelta
import pytz
import requests
from scripts.shared.source import SourceBase, RawCandidate, ExtractedScreening, main_for
from scripts.shared.films import clean_text, stable_id
from scripts.shared.http import BROWSER_UA, TIMEOUT, warn_blocked

log = logging.getLogger(__name__)

SITE = "https://www.theavalon.org"
FEED_URL = (
    "https://prod5.agileticketing.net/websales/feed.ashx"
    "?guid=ebe3acab-05c7-4109-9a69-78d1846b26af&showslist=true&format=json"
)
THEATER = "avalon"
ET = pytz.timezone("America/New_York")


def _props(show: dict) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for p in show.get("CustomProperties") or []:
        name, value = (p.get("Name") or "").strip(), (p.get("Value") or "").strip()
        if name and value:
            out.setdefault(name, []).append(value)
    return out


def parse_feed(data: dict) -> list[RawCandidate]:
    out: list[RawCandidate] = []
    for show in data.get("ArrayOfShows") or []:
        props = _props(show)
        year = None
        for v in props.get("Release Year", []):
            if v[:4].isdigit():
                year = int(v[:4])
                break
        for showing in show.get("CurrentShowings") or []:
            if showing.get("DateTBD") or not showing.get("StartDate"):
                continue
            if showing.get("ContentDelivery") not in (None, "", "InPerson"):
                continue  # virtual screenings are not showtimes
            out.append({
                "show_id": show.get("ID"),
                "showing_id": showing.get("ID"),
                "title": (show.get("Name") or "").strip(),
                "year": year,
                "director": ", ".join(props.get("Director", [])) or None,
                "runtime": int(show["Duration"]) if str(show.get("Duration") or "").isdigit() else None,
                "description": clean_text(show.get("ShortDescription")),
                "image": show.get("EventImage") or None,
                "start": showing["StartDate"],
                "end": showing.get("EndDate"),
                "purchase_url": showing.get("LegacyPurchaseLink") or show.get("InfoLink"),
                "info_url": show.get("InfoLink"),
                "screen": (showing.get("Venue") or {}).get("Name"),
                "sales_state": showing.get("SalesState"),
            })
    return out


class AvalonSource(SourceBase):
    source_key = "avalon"
    schedule = "10 9 * * *"
    lists_full_schedule = True

    def fetch(self) -> list[RawCandidate]:
        resp = requests.get(FEED_URL, headers={"User-Agent": BROWSER_UA, "Accept": "application/json, text/plain, */*"}, timeout=TIMEOUT)
        if resp.status_code == 403 or "json" not in (resp.headers.get("Content-Type") or ""):
            warn_blocked(self.source_key, FEED_URL, resp.status_code)
            return []
        resp.raise_for_status()
        items = parse_feed(resp.json())
        log.info("avalon: %d showings", len(items))
        return items

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        if not raw.get("title"):
            return []
        try:
            local = ET.localize(datetime.strptime(raw["start"][:19], "%Y-%m-%dT%H:%M:%S"))
        except ValueError:
            return []
        end = None
        if raw.get("end"):
            try:
                end = ET.localize(datetime.strptime(raw["end"][:19], "%Y-%m-%dT%H:%M:%S")).isoformat()
            except ValueError:
                end = None
        if end is None and raw.get("runtime"):
            end = (local + timedelta(minutes=raw["runtime"])).isoformat()
        sold_out = raw.get("sales_state") == "SoldOut"
        payload = {
            "title": raw["title"],
            "film_year": raw.get("year"),
            "director": raw.get("director"),
            "runtime_min": raw.get("runtime"),
            "format": None,
            "series": None,
            "description": raw.get("description"),
            "poster_url": raw.get("image"),
            "start_at": local.isoformat(),
            "end_at": end,
            "theater": THEATER,
            "url": raw.get("purchase_url") or raw.get("info_url") or SITE,
            "cost_text": "Sold out" if sold_out else None,
            "source_url": f"{SITE}/films/",
        }
        return [{"external_id": stable_id(THEATER, raw.get("showing_id") or raw["start"], raw["title"]), "payload": payload}]


if __name__ == "__main__":
    main_for(AvalonSource)

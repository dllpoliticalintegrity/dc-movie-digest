from pathlib import Path
from scripts.data_import.foureye import run as foureye
from scripts.data_import.foureye.run import FourEyeSource, parse_catalog

FX = Path("tests/fixtures/foureye/catalog.html")


def _payloads():
    src = FourEyeSource()
    return [e for r in parse_catalog(FX.read_text(encoding="utf-8")) for e in src.extract(r)]


def test_parses_every_screening_in_the_catalog():
    rows = parse_catalog(FX.read_text(encoding="utf-8"))
    assert len(rows) == 19 and len({r["datetime_id"] for r in rows}) == 19
    assert rows[0]["timestamp"] == "2026-11-05T19:00"                    # sorted by time


def test_extract_builds_screenings_linked_to_their_ticket_pages():
    out = _payloads()
    assert len({e["external_id"] for e in out}) == 19
    first = out[0]["payload"]
    assert first["title"] == "Blue Moon"                                  # trailing space dropped
    assert first["theater"] == "4eye-film-center" and first["start_at"] == "2026-11-05T19:00:00-05:00"
    assert first["url"] == "https://patron.4eyefilmcenter.org/ticketing/4eye/8f8e0505-a3ca-43c3-ae0d-cdee80921528"
    assert first["poster_url"].startswith("https://storage.googleapis.com/evolvarts-posters/")
    # both spellings of the apostrophe become one film
    assert {e["payload"]["title"] for e in out if "President" in e["payload"]["title"]} == {"All the President's Men"}


def test_sold_out_tags_and_presenter():
    src = FourEyeSource()
    raw = {"datetime_id": "d1", "name": "CINEMA PARADISO (1988)", "timestamp": "2026-11-20T19:00", "timezone": "America/New_York",
           "concert_datetime_ticket_spec_id": "t1", "tags": "Italian Classics", "presenter": "The Italian Embassy", "sold_out": True}
    p = src.extract(raw)[0]["payload"]
    assert p["title"] == "Cinema Paradiso" and p["film_year"] == 1988
    assert p["series"] == "Italian Classics" and p["description"] == "Presented by The Italian Embassy"
    assert p["cost_text"] == "Sold out"


def test_an_empty_catalog_does_not_prune(monkeypatch):
    class Resp:
        text = "<html><body>no events</body></html>"
        status_code = 200
        headers = {}
    monkeypatch.setattr(foureye.http, "get", lambda url, **kw: Resp())
    src = FourEyeSource()
    assert src.fetch() == [] and src.lists_full_schedule is False

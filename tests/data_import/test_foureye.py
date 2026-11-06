from datetime import date
from pathlib import Path
from scripts.data_import.foureye import run as foureye
from scripts.data_import.foureye.run import FourEyeSource, parse_now_playing, parse_when

FX = Path("tests/fixtures/foureye/now-playing.html")
TODAY = date(2026, 11, 6)


def _payloads():
    src = FourEyeSource(today=TODAY)
    return [e["payload"] for r in parse_now_playing(FX.read_text(encoding="utf-8")) for e in src.extract(r)]


def test_every_card_becomes_one_screening():
    rows = parse_now_playing(FX.read_text(encoding="utf-8"))
    assert len(rows) == 20 and len({r["ticket_id"] for r in rows}) == 20
    out = _payloads()
    assert len(out) == 20
    assert [p["start_at"][:16] for p in out][:2] == ["2026-11-04T19:00", "2026-11-05T19:00"]


def test_dates_come_from_the_card_text_or_the_day_block():
    by_start = {p["start_at"]: p for p in _payloads()}
    # this week's card: "Fri Nov 6 · 7:00 PM"
    assert by_start["2026-11-06T19:00:00-05:00"]["title"] == "All the President's Men"
    # a later day's card says only "7:00 PM", under the block for 2026-11-12
    assert by_start["2026-11-12T19:00:00-05:00"]["title"] == "Syriana"
    assert by_start["2026-11-15T15:00:00-05:00"]["title"] == "Georgia O'Keeffe: The Brightness of Light"


def test_payload_links_the_showings_ticket_page():
    p = next(p for p in _payloads() if p["title"] == "Blue Moon")
    assert p["theater"] == "4eye-film-center"
    assert p["url"] == "https://patron.4eyefilmcenter.org/ticketing/4eye/8f8e0505-a3ca-43c3-ae0d-cdee80921528"
    assert p["poster_url"] and p["cost_text"] is None
    # both spellings of the apostrophe become one film
    assert {p["title"] for p in _payloads() if "President" in p["title"]} == {"All the President's Men"}


def test_year_follows_the_weekday():
    assert parse_when("Fri Nov 6 · 7:00 PM", TODAY).isoformat() == "2026-11-06T19:00:00-05:00"
    # in late December, "Sat Jan 2" is next year's
    assert parse_when("Sat Jan 2 · 2:00 PM", date(2026, 12, 28)).isoformat() == "2027-01-02T14:00:00-05:00"
    assert parse_when("12:00 PM", TODAY) is None


def test_chips_and_sold_out():
    src = FourEyeSource(today=TODAY)
    raw = {"ticket_id": "t1", "ticket_url": "https://patron.4eyefilmcenter.org/ticketing/4eye/t1", "title": "CINEMA PARADISO (1988)",
           "when": "Fri Nov 20 · 7:00 PM", "day": None, "chips": ["Italian Classics"], "button": "Sold Out", "poster": None}
    p = src.extract(raw)[0]["payload"]
    assert p["title"] == "Cinema Paradiso" and p["film_year"] == 1988
    assert p["series"] == "Italian Classics" and p["cost_text"] == "Sold out"


def test_an_empty_page_does_not_prune(monkeypatch):
    class Resp:
        text = "<html><head><title>What's On</title></head><body></body></html>"
        status_code = 200
    monkeypatch.setattr(foureye.http, "get", lambda url, **kw: Resp())
    src = FourEyeSource()
    assert src.fetch() == [] and src.lists_full_schedule is False

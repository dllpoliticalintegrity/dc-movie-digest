from pathlib import Path
import re
import responses
from scripts.data_import.afisilver.run import AFISilverSource, AJAX_URL, clean_title, parse_calendar, parse_detail, parse_series_page

FX = Path("tests/fixtures/afisilver")


def test_clean_title():
    assert clean_title("JURASSIC PARK (1993)") == ("Jurassic Park", 1993, None)
    assert clean_title("KEN RUSSELL'S THE DEVILS in 35mm") == ("Ken Russell's The Devils", None, "35mm")
    assert clean_title("My Brilliant Career") == ("My Brilliant Career", None, None)


def test_parse_calendar_one_row_per_showtime():
    rows = parse_calendar(FX.joinpath("calendar-2026-11.html").read_text())
    assert rows, "fixture should contain showtimes"
    assert all(r["date"].startswith("2026-11-") for r in rows)
    assert {r["date"] for r in rows} >= {"2026-11-01"}
    coco = next(r for r in rows if r["title_raw"] == "COCO" and r["date"] == "2026-11-01")
    assert (coco["hour"], coco["minute"]) == (11, 0)
    assert coco["attributes"] == ["FREE"]
    assert coco["film_id"] == "0100001764"
    assert coco["detail_url"] == "https://silver.afi.com/movies/detail/0100001764"
    assert coco["blurb"].startswith("Pixar creates")
    jp = next(r for r in rows if r["title_raw"].startswith("JURASSIC PARK") and r["date"] == "2026-11-01")
    assert (jp["hour"], jp["minute"]) == (15, 45)


def test_parse_detail_reads_credit_line_and_runtime():
    info = parse_detail(FX.joinpath("detail-0100005732.html").read_text())
    assert info["runtime_min"] == 99
    assert info["series_url"] == "https://silver.afi.com/events/detail/0000000190/"
    assert info["description"].startswith("HOW THE TORONTO GODSPELL")


def test_extract_builds_payload_with_attributes_and_detail():
    src = AFISilverSource()
    src._details["0100001764"] = {"director": "Lee Unkrich", "film_year": 2017, "runtime_min": 105}
    rows = parse_calendar(FX.joinpath("calendar-2026-11.html").read_text())
    coco = next(r for r in rows if r["title_raw"] == "COCO" and r["date"] == "2026-11-01")
    [ex] = src.extract(coco)
    p = ex["payload"]
    assert p["title"] == "Coco" and p["film_year"] == 2017 and p["director"] == "Lee Unkrich"
    assert p["start_at"] == "2026-11-01T11:00:00-05:00"      # DST ends at 2am on Nov 1, 2026, so 11am is EST
    assert p["theater"] == "afi-silver" and p["cost_text"] == "Free"
    assert p["description"].startswith("Free. Pixar")
    assert p["end_at"] == "2026-11-01T12:45:00-05:00"
    jp = next(r for r in rows if r["title_raw"].startswith("JURASSIC PARK") and r["date"] == "2026-11-01")
    [ex2] = src.extract(jp)
    assert ex2["payload"]["film_year"] == 1993 and ex2["payload"]["format"] is None
    assert ex["external_id"] != ex2["external_id"]
    assert src.extract(coco)[0]["external_id"] == ex["external_id"]   # stable


def test_parse_detail_does_not_take_site_headings_as_the_series():
    info = parse_detail(FX.joinpath("detail-0100000258.html").read_text())
    assert "series" not in info
    assert info["series_url"] == "https://silver.afi.com/events/detail/0000000206/"
    assert info["director"] == "Roy William Neill" and info["runtime_min"] == 81
    assert info["description"].startswith("80th Anniversary | Intro by Film Noir Foundation founder")
    assert "In this spellbinding adaptation" in info["description"]


def test_parse_series_page():
    assert parse_series_page(FX.joinpath("series-0000000206.html").read_text()) == "Noir City DC 2026"
    assert parse_series_page("<html><head><title>Big Night | AFI Silver</title></head></html>") == "Big Night"
    assert parse_series_page("<html><h2>STAY CONNECTED</h2></html>") is None


@responses.activate
def test_fetch_names_series_from_the_series_page(monkeypatch):
    calendar = FX.joinpath("calendar-2026-11.html").read_text()
    responses.add(responses.POST, AJAX_URL, body=calendar)
    responses.add(responses.GET, re.compile(r"https://silver\.afi\.com/movies/detail/\d+/"),
                  body=FX.joinpath("detail-0100000258.html").read_text())
    responses.add(responses.GET, "https://silver.afi.com/events/detail/0000000206/",
                  body=FX.joinpath("series-0000000206.html").read_text())
    src = AFISilverSource()
    monkeypatch.setattr(src, "_months", lambda today=None: [(2026, 11)])
    rows = src.fetch()
    series = {ex["payload"]["series"] for r in rows for ex in src.extract(r)}
    assert series == {"Noir City DC 2026"}
    series_calls = [c for c in responses.calls if "/events/detail/" in c.request.url]
    assert len(series_calls) == 1          # each series page is fetched once


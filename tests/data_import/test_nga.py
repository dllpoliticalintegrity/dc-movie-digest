from pathlib import Path
from scripts.data_import.nga.run import NGASource, parse_calendar

FX = Path("tests/fixtures/nga")


def test_parse_calendar_keeps_film_cards_only():
    rows = parse_calendar(FX.joinpath("calendar.html").read_text())
    assert rows and all(r["start"] for r in rows)
    first = rows[0]
    assert first["href"].startswith("/calendar/") and "evd=" in first["href"]
    assert first["occurrence"] and len(first["occurrence"]) == 12
    assert first["series"]


def test_extract():
    rows = parse_calendar(FX.joinpath("calendar.html").read_text())
    [ex] = NGASource().extract(rows[0])
    p = ex["payload"]
    assert p["theater"] == "nga" and p["cost_text"] == "Free"
    assert p["url"].startswith("https://www.nga.gov/calendar/")
    assert p["start_at"].endswith("-04:00") or p["start_at"].endswith("-05:00")
    assert p["description"].startswith("East Building Auditorium.")

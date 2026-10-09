from pathlib import Path
from scripts.data_import.imax.run import IMAXSource, parse_page, to_24h

FX = Path("tests/fixtures/imax")


def test_to_24h_follows_bigscreen_convention():
    assert to_24h("10:30a") == (10, 30)
    assert to_24h("12:00") == (12, 0)
    assert to_24h("4:00") == (16, 0)
    assert to_24h("12:15a") == (0, 15)
    assert to_24h("tba") is None


def test_parse_airbus_day():
    rows = parse_page(FX.joinpath("airbus-2026-10-09.html").read_text(), "9785")
    starts = {(r["title"], r["start_local"]) for r in rows}
    assert ("Space: The New Frontier", "2026-10-09T10:30") in starts
    assert ("Space: The New Frontier", "2026-10-09T16:00") in starts
    space = next(r for r in rows if r["title"] == "Space: The New Frontier")
    assert space["runtime"] == 40 and space["year"] is None and space["category"] is None
    blue = next(r for r in rows if r["title"].startswith("The Blue Angels"))
    assert blue["year"] == 2024 and blue["runtime"] == 93


def test_extract_hollywood_feature():
    rows = parse_page(FX.joinpath("lockheed-2026-10-26.html").read_text(), "1251")
    [row] = rows
    [ex] = IMAXSource().extract(row)
    p = ex["payload"]
    assert p["title"] == "The Great Waldo Pepper" and p["film_year"] == 1975
    assert p["theater"] == "lockheed-martin-imax" and p["format"] == "imax"
    assert p["series"] == "Classic Movies Back on the Big Screen"
    assert p["start_at"] == "2026-10-26T19:00:00-04:00"
    assert p["url"] == "https://www.si.edu/theaters/lockheedmartin"


def test_extract_strips_imax_suffix_and_keeps_3d_note():
    rows = parse_page(FX.joinpath("airbus-2026-10-09.html").read_text(), "9785")
    out = {ex["payload"]["title"]: ex["payload"] for r in rows for ex in IMAXSource().extract(r)}
    assert "The Blue Angels" in out
    wingsuit = next(p for t, p in out.items() if t.startswith("Wingsuit"))
    assert wingsuit["description"] == "3d Projection"


def test_page_without_schedule():
    assert parse_page("<html><h2>No showtimes</h2></html>", "9785") == []

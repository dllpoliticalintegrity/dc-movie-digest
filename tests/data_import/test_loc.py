import json
from pathlib import Path
from scripts.data_import.loc.run import LOCSource, campus_theater, parse_results

FX = Path("tests/fixtures/loc")


def test_parse_results_keeps_film_screenings():
    rows = parse_results(json.loads(FX.joinpath("film_events.json").read_text()))
    titles = [r["title"] for r in rows]
    assert "The Red House (1947)" in titles
    red = next(r for r in rows if r["title"] == "The Red House (1947)")
    assert red["start"] == "2026-10-08T19:30:00-04:00" and red["campus"] == "Packard Campus"
    assert red["description"].endswith("(Film)")


def test_campus_mapping():
    assert campus_theater({"campus": "Packard Campus"}) == "packard-campus"
    assert campus_theater({"campus": "Main Campus"}) == "library-of-congress"
    assert campus_theater({"campus": "Elsewhere"}) is None


def test_extract_parses_title_year_and_credit_line():
    rows = parse_results(json.loads(FX.joinpath("film_events.json").read_text()))
    red = next(r for r in rows if r["title"] == "The Red House (1947)")
    [ex] = LOCSource().extract(red)
    p = ex["payload"]
    assert p["title"] == "The Red House" and p["film_year"] == 1947
    assert p["director"] == "Delmer Daves" and p["runtime_min"] == 100
    assert p["theater"] == "packard-campus" and p["cost_text"] == "Free"
    assert p["start_at"] == "2026-10-08T19:30:00-04:00" and p["end_at"] == "2026-10-08T22:00:00-04:00"
    assert p["description"].startswith("Packard Campus Theater.")
    drac = next(r for r in rows if r["title"].startswith("Drácula"))
    assert LOCSource().extract(drac)[0]["payload"]["title"] == "Drácula"

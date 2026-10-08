import json
from pathlib import Path
from scripts.data_import.alamo.run import AlamoSource, parse_schedule

FX = Path("tests/fixtures/alamo")


def _rows():
    data = json.loads(FX.joinpath("schedule.json").read_text())
    det = json.loads(FX.joinpath("presentation-9-to-5.json").read_text())
    return parse_schedule(data, {"9-to-5": det})


def test_parse_schedule_joins_sessions_to_presentations():
    rows = _rows()
    assert rows and {r["cinema_id"] for r in rows} == {"1101", "1102"}
    nine = next(r for r in rows if r["slug"] == "9-to-5")
    assert nine["title"] == "9 to 5" and nine["runtime"] == 110 and nine["release_year"] == 1980
    assert nine["format_slug"] == "2d-digital"
    prime = next(r for r in rows if r["slug"] == "primetime")
    assert prime["series"] == "Fantastic Fest Presents"


def test_extract_maps_cinemas_to_theaters():
    src = AlamoSource()
    rows = _rows()
    nine = next(r for r in rows if r["slug"] == "9-to-5" and r["cinema_id"] == "1101")
    [ex] = src.extract(nine)
    p = ex["payload"]
    assert p["theater"] == "alamo-dc" and p["film_year"] == 1980 and p["format"] == "digital"
    assert p["start_at"].endswith("-04:00") and p["url"] == "https://drafthouse.com/dc/show/9-to-5"
    assert p["end_at"] is not None
    other = next(r for r in rows if r["cinema_id"] == "1102")
    assert src.extract(other)[0]["payload"]["theater"] == "alamo-crystal-city"
    ids = {src.extract(r)[0]["external_id"] for r in rows}
    assert len(ids) == len(rows)

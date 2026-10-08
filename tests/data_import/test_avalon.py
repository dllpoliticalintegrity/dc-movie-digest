import json
from pathlib import Path
from scripts.data_import.avalon.run import AvalonSource, parse_feed

FX = Path("tests/fixtures/avalon")


def test_parse_feed_flattens_showings_with_film_info():
    rows = parse_feed(json.loads(FX.joinpath("feed.json").read_text()))
    assert len(rows) == 7
    c = next(r for r in rows if r["title"] == "Coutures")
    assert c["year"] == 2026 and c["director"] == "Alice Winocour" and c["runtime"] == 104
    assert c["start"] == "2026-10-21T20:00:00" and c["screen"] == "Avalon 1"
    assert c["purchase_url"].startswith("https://prod5.agileticketing.net/websales/pages/ticketsearchcriteria.aspx?evtinfo=658195")


def test_extract_assumes_eastern_time():
    rows = parse_feed(json.loads(FX.joinpath("feed.json").read_text()))
    c = next(r for r in rows if r["title"] == "Coutures")
    [ex] = AvalonSource().extract(c)
    p = ex["payload"]
    assert p["start_at"] == "2026-10-21T20:00:00-04:00"
    assert p["end_at"] == "2026-10-21T21:44:00-04:00"
    assert p["theater"] == "avalon" and p["film_year"] == 2026
    assert p["poster_url"].startswith("https://prod5.agileticketing.net/images/")

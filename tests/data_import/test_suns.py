import json
from pathlib import Path
from scripts.data_import.suns.run import SunsSource, parse_listings

FX = Path("tests/fixtures/suns")


def _rows():
    data = json.loads(FX.joinpath("listings.json").read_text())
    show = json.loads(FX.joinpath("show-427223.json").read_text())
    return parse_listings(data, {427223: show})


def test_join_listings_to_movies_and_show():
    rows = _rows()
    assert len(rows) == 6
    hell = next(r for r in rows if r["movie_id"] == 427223)
    assert hell["title"] == "HELLRAISER III: HELL ON EARTH"
    assert hell["release_year"] == 1992 and hell["runtime"] == 93
    assert hell["director"] == "Anthony Hickox"
    assert hell["link"] == "https://sunscinema.com/movies/hellraiser-iii-hell-on-earth/"
    assert hell["description"] == "What started in Hell will end on Earth."


def test_extract_localizes_filmbot_timestamp():
    src = SunsSource()
    hell = next(r for r in _rows() if r["movie_id"] == 427223)
    [ex] = src.extract(hell)
    p = ex["payload"]
    assert p["title"] == "Hellraiser III: Hell on Earth"   # smart-title of an all-caps listing
    assert p["start_at"] == "2026-10-08T19:00:00-04:00"
    assert p["end_at"] == "2026-10-08T20:33:00-04:00"
    assert p["theater"] == "suns-cinema" and p["url"] == "https://sunscinema.com/purchase/427323/"
    assert p["film_year"] == 1992 and p["format"] is None
    assert ex["external_id"] == src.extract(hell)[0]["external_id"]

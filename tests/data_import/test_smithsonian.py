import json
from pathlib import Path
from scripts.data_import.smithsonian.run import SmithsonianSource, parse_feed

FX = Path("tests/fixtures/smithsonian")


def test_parse_feed_keeps_only_in_person_films_at_mapped_venues():
    rows = parse_feed(json.loads(FX.joinpath("trumba.json").read_text()))
    assert [r["title"] for r in rows] == ["Center Stage", "Farewell My Concubine", "The Adventures of Prince Achmed"]
    assert all(r["theater"] == "freer" for r in rows)
    first = rows[0]
    assert first["series"] == "Identity and Belonging in Chinese Cinema"
    assert first["room"] == "Meyer Auditorium"
    assert first["ticket_url"] and first["ticket_url"].startswith("http")


def test_extract_applies_offset_and_parses_description():
    rows = parse_feed(json.loads(FX.joinpath("trumba.json").read_text()))
    [ex] = SmithsonianSource().extract(rows[0])
    p = ex["payload"]
    assert p["theater"] == "freer" and p["start_at"].endswith("-04:00")
    assert p["description"].startswith("Meyer Auditorium.")
    assert p["cost_text"] and "Free" in p["cost_text"]
    assert ex["external_id"] == SmithsonianSource().extract(rows[0])[0]["external_id"]

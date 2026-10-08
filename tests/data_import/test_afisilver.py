from pathlib import Path
from scripts.data_import.afisilver.run import AFISilverSource, clean_title, parse_calendar, parse_detail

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

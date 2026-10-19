import json
from datetime import date, datetime
from pathlib import Path
import pytest
from scripts.shared.fandango import clean_title, format_of, notes_of, parse_day, window_dates
from scripts.data_import.amc.run import AMCSource
from scripts.data_import.regal.run import RegalSource

FX = Path("tests/fixtures/fandango")


def load(name):
    return json.loads(FX.joinpath(name).read_text())


@pytest.mark.parametrize("raw,expected", [
    ("Other Mommy (2026)", ("Other Mommy", 2026, None)),
    ("Pan's Labyrinth 20th Anniversary (2026)", ("Pan's Labyrinth", None, "20th Anniversary")),
    ("Moonlight 10th Anniversary Remastered (2026)", ("Moonlight", None, "10th Anniversary Remastered")),
    ("9 to 5 Re-Release (2026)", ("9 to 5", None, "Re-Release")),
    ("Avengers Endgame: Encore (2026)", ("Avengers Endgame", None, "Encore")),
    ("The Blue Angels - The IMAX Experience", ("The Blue Angels", None, None)),
    ("Coyote vs. Acme", ("Coyote vs. Acme", None, None)),
    ("Encore (2026)", ("Encore", 2026, None)),
])
def test_clean_title(raw, expected):
    assert clean_title(raw) == expected


def test_format_of():
    assert format_of(["70MM Film", "Reserved seating"]) == "70mm"
    assert format_of(["IMAX", "IMAX 70MM Film"]) == "imax70"
    assert format_of(["IMAX", "IMAX with Laser"]) == "imax"
    assert format_of(["Dolby Cinema @ AMC", "Laser at AMC"]) == "digital"


def test_notes_skip_seating_boilerplate():
    notes = notes_of(["4DX", "Reserved seating", "No passes", "Closed caption", "Open caption", "Spanish Language"])
    assert notes == ["4DX", "Open caption", "Spanish Language"]


def test_window_dates_keeps_two_weeks():
    days = window_dates(load("calendar-AATAR.json"), date(2026, 10, 9))
    assert days[0] == "2026-10-09" and days[-1] == "2026-10-22" and len(days) == 14


def test_parse_day_flattens_variants():
    rows = parse_day(load("showtimes-AATAR-2026-10-10.json"), "AATAR")
    assert rows and all(r["fandango_id"] == "AATAR" for r in rows)
    odyssey = [r for r in rows if r["title"].startswith("The Odyssey")]
    assert odyssey and "70MM Film" in odyssey[0]["amenities"]


def test_regal_extract_70mm_and_fathom():
    rows = parse_day(load("showtimes-AATAR-2026-10-10.json"), "AATAR")
    src = RegalSource()
    [odyssey] = src.extract(next(r for r in rows if r["title"].startswith("The Odyssey")))
    p = odyssey["payload"]
    assert p["theater"] == "regal-gallery-place" and p["format"] == "70mm"
    assert p["title"] == "The Odyssey" and p["film_year"] == 2026 and p["series"] is None
    assert p["start_at"].startswith("2026-10-10T") and p["start_at"].endswith("-04:00")
    assert p["url"] == "https://www.regmovies.com/theatres/regal-gallery-place-4dx-1551?date=2026-10-10"
    [pans] = src.extract(next(r for r in rows if r["title"].startswith("Pan's")))
    q = pans["payload"]
    assert q["title"] == "Pan's Labyrinth" and q["film_year"] is None
    # Fandango tags it "Fathom Features" (a distribution label); the anniversary title makes it a reissue
    assert q["series"] == "Re-release" and q["description"].startswith("20th Anniversary")


def test_regal_imax():
    rows = parse_day(load("showtimes-AARON-2026-10-10.json"), "AARON")
    formats = {(r["title"], ex["payload"]["format"]) for r in rows for ex in RegalSource().extract(r)}
    assert ("The Odyssey (2026)", "imax") in formats
    assert ("Spider-Man: Brand New Day (2026)", "digital") in formats


def test_amc_extract_and_keys_unique():
    rows = parse_day(load("showtimes-AAQPV-2026-12-18.json"), "AAQPV")
    src = AMCSource()
    out = [ex for r in rows for ex in src.extract(r)]
    assert len(out) == len(rows)
    assert len({ex["external_id"] for ex in out}) == len(out)
    p = out[0]["payload"]
    assert p["theater"] == "amc-georgetown"
    assert p["url"] == "https://www.amctheatres.com/movie-theatres/washington-d-c/amc-georgetown-14/showtimes?date=2026-12-18"


def test_unknown_theater_is_dropped():
    rows = parse_day(load("showtimes-AATAR-2026-10-10.json"), "AATAR")
    assert AMCSource().extract(rows[0]) == []


def test_repertory_bookings_get_a_series():
    rows = parse_day(load("showtimes-AATAR-2026-10-09.json"), "AATAR")
    by_title = {}
    for r in rows:
        for ex in RegalSource().extract(r):
            by_title[ex["payload"]["title"]] = ex["payload"]
    assert by_title["In the Mouth of Madness"]["series"] == "Repertory"
    assert by_title["In the Mouth of Madness"]["film_year"] is None
    assert by_title["Monster Mia"]["series"] is None          # new release with a bare title
    assert by_title["Other Mommy"]["series"] is None


def test_old_release_date_keeps_original_year():
    raw = {"fandango_id": "AATAR", "movie_id": 1, "title": "Instructions Not Included", "runtime": 115,
           "release_date": "2013-08-30", "amenities": [], "ticketing_date": "2026-10-10+19:00", "showtime_key": "k"}
    [ex] = RegalSource().extract(raw)
    assert ex["payload"]["film_year"] == 2013 and ex["payload"]["series"] == "Repertory"


def test_block_midway_disables_pruning(monkeypatch):
    import scripts.shared.fandango as fd
    src = RegalSource()
    src._theaters = {"AATAR": "regal-gallery-place", "AARON": "regal-majestic"}
    calls = []

    def fake_get(session, url, **params):
        calls.append(url)
        if "AARON" in url:
            return None          # blocked on the second theater
        if "theaterCalendar" in url:
            return {"showtimeDates": [datetime.now(fd.ET).date().isoformat()]}
        return load("showtimes-AATAR-2026-10-10.json")

    monkeypatch.setattr(fd, "PAUSE_S", 0)
    monkeypatch.setattr(src, "_get", fake_get)
    rows = src.fetch()
    assert rows and src.lists_full_schedule is False
    assert RegalSource.lists_full_schedule is True


def test_fathom_features_is_a_first_run_label_not_an_event():
    from scripts.data_import.amc.run import AMCSource
    src = AMCSource()
    raw = {"fandango_id": "AAQPV", "movie_id": 1, "title": "Wildwood (2026)", "runtime": 100, "release_date": "2026-10-23",
           "amenities": ["Closed caption", "Recliner Seats", "Fathom Features", "Laser at AMC"],
           "ticketing_date": "2026-10-24+12:30", "showtime_key": "k1", "sold_out": False}
    p = src.extract(raw)[0]["payload"]
    assert p["series"] is None and p["film_year"] == 2026
    p = src.extract(dict(raw, amenities=["Fathom Events"], showtime_key="k2"))[0]["payload"]
    assert p["series"] == "Fathom Events"

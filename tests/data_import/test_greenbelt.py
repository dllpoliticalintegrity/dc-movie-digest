from datetime import datetime
from pathlib import Path
import pytz
from scripts.data_import.greenbelt.run import GreenbeltSource, movie_urls_from_sitemap, parse_movie_page, resolve_showtime

FX = Path("tests/fixtures/greenbelt")
ET = pytz.timezone("America/New_York")
TODAY = ET.localize(datetime(2026, 10, 8, 12, 0))


def test_sitemap_yields_movie_pages():
    urls = movie_urls_from_sitemap(FX.joinpath("sitemap.xml").read_text())
    assert "https://www.greenbeltcinema.org/movie/digger/" in urls
    assert all(u.startswith("https://www.greenbeltcinema.org/movie/") for u in urls)


def test_parse_movie_page_reads_json_ld_and_showtimes():
    rows = parse_movie_page(FX.joinpath("movie-digger.html").read_text(), "https://www.greenbeltcinema.org/movie/digger/", today=TODAY)
    assert len(rows) == 7
    first = rows[0]
    assert first["title"] == "Digger" and first["year"] is None and first["director"] == "Alejandro G. Iñárritu"
    assert first["runtime"] == 129
    assert first["start"] == "2026-10-08T17:20:00-04:00" and first["showing_id"] == "4034969"


def test_resolve_showtime_rolls_into_next_year():
    assert resolve_showtime("January 3, 7:00 pm", TODAY).isoformat() == "2027-01-03T19:00:00-05:00"
    assert resolve_showtime("October 5, 5:00 pm", TODAY).isoformat() == "2026-10-05T17:00:00-04:00"  # within the 7-day grace


def test_extract():
    rows = parse_movie_page(FX.joinpath("movie-digger.html").read_text(), "https://www.greenbeltcinema.org/movie/digger/", today=TODAY)
    [ex] = GreenbeltSource().extract(rows[0])
    p = ex["payload"]
    assert p["theater"] == "old-greenbelt" and p["end_at"] == "2026-10-08T19:29:00-04:00"
    assert p["url"] == "https://greenbeltcinema.org/checkout/showing/digger/4034969"


def test_year_comes_from_the_page_slug_not_the_booking_date():
    html = FX.joinpath("movie-digger.html").read_text().replace('"name":"Digger"', '"name":"The Searchers"')
    rows = parse_movie_page(html, "https://www.greenbeltcinema.org/movie/the-searchers-1956/", today=TODAY)
    assert rows[0]["title"] == "The Searchers" and rows[0]["year"] == 1956

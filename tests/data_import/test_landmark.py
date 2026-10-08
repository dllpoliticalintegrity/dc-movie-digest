import json
from pathlib import Path
from scripts.data_import.landmark.run import LandmarkSource, build_prefix, movie_index, parse_schedule, series_index

FX = Path("tests/fixtures/landmark")


def test_build_prefix_picks_latest_build():
    assert build_prefix(FX.joinpath("theater-page.html").read_text()) == "https://cms-assets.webediamovies.pro/prod/landmarktheatres/2026-10-08/"
    assert build_prefix("<html></html>") is None


def test_parse_schedule_joins_titles_and_series():
    movies = movie_index(json.loads(FX.joinpath("movies.json").read_text()))
    series = series_index(json.loads(FX.joinpath("events.json").read_text()))
    rows = parse_schedule(json.loads(FX.joinpath("schedule-X0WLT.json").read_text()), "X0WLT", movies, series)
    assert rows and {r["title"] for r in rows} == {"Digger", "The Descent"}
    descent = next(r for r in rows if r["movie_id"] == "47101")
    assert descent["series"] == "Test Series Night"
    assert descent["tickets"].startswith("https://booking.landmarktheatres.com/")
    assert "Format.Projection.Digital" in descent["tags"]


def test_extract():
    movies = movie_index(json.loads(FX.joinpath("movies.json").read_text()))
    rows = parse_schedule(json.loads(FX.joinpath("schedule-X0WLT.json").read_text()), "X0WLT", movies)
    descent = next(r for r in rows if r["movie_id"] == "47101")
    [ex] = LandmarkSource().extract(descent)
    p = ex["payload"]
    assert p["theater"] == "atlantic-plumbing" and p["format"] == "digital"
    assert p["start_at"] == "2026-10-09T22:00:00-04:00"
    assert p["url"].startswith("https://booking.landmarktheatres.com/")
    unknown = dict(descent, theater_code="X06OA")
    assert LandmarkSource().extract(unknown) == []

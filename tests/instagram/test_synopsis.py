import json
import responses
from scripts.instagram import story, synopsis
from scripts.instagram.lineup import Entry, Highlight, Stop, load_config

API = "https://api.themoviedb.org/3"


def entry(title="Touch of Evil", year=1958, tmdb_id=1480, description="$5 tickets | A noir classic set in a border town."):
    row = {"title": title, "start_at": "2026-12-15T00:00:00+00:00", "theater": "bethesda-row", "tmdb_id": tmdb_id,
           "description": description}
    return Entry(title=title, year=year, stops=[Stop("bethesda-row", [row])])


@responses.activate
def test_overview_by_the_sites_tmdb_id_cached(tmp_path):
    responses.add(responses.GET, f"{API}/movie/1480", json={"overview": "  A stark, perverse story of murder,\n kidnapping and police corruption. "})
    e = entry()
    assert synopsis.synopsis(e, "k", tmp_path) == "A stark, perverse story of murder, kidnapping and police corruption."
    assert synopsis.synopsis(e, "k", tmp_path) == "A stark, perverse story of murder, kidnapping and police corruption."
    assert len(responses.calls) == 1 and "language=en-US" in responses.calls[0].request.url


@responses.activate
def test_search_when_the_site_has_no_match_and_remember_a_miss(tmp_path):
    responses.add(responses.GET, f"{API}/search/movie", json={"results": [{"id": 77, "title": "Gilda"}]})
    responses.add(responses.GET, f"{API}/movie/77", json={"overview": "A gambler meets his old flame."})
    assert synopsis.synopsis(entry("Gilda", 1946, tmdb_id=0), "k", tmp_path) == "A gambler meets his old flame."
    responses.add(responses.GET, f"{API}/search/movie", json={"results": []})
    assert synopsis.synopsis(entry("Nothing Like It", 2026, tmdb_id=None), "k", tmp_path) is None
    calls = len(responses.calls)
    assert synopsis.synopsis(entry("Nothing Like It", 2026, tmdb_id=None), "k", tmp_path) is None
    assert len(responses.calls) == calls                                        # the miss is remembered


@responses.activate
def test_no_key_or_a_failure_falls_back(tmp_path, monkeypatch):
    monkeypatch.delenv("TMDB_API_KEY", raising=False)
    assert synopsis.synopsis(entry(), None, tmp_path) is None and len(responses.calls) == 0
    responses.add(responses.GET, f"{API}/movie/1480", status=500)
    assert synopsis.synopsis(entry(), "k", tmp_path) is None
    responses.add(responses.GET, f"{API}/movie/1481", json={"overview": ""})
    assert synopsis.synopsis(entry(tmdb_id=1481), "k", tmp_path) is None
    assert synopsis.synopses([entry(), entry()], tmp_path, "k") == {}


def test_slide_uses_the_tmdb_synopsis_else_the_theaters_text():
    from datetime import date
    cfg = load_config()
    h = Highlight(entry=entry(), day=date(2026, 12, 14))
    tmdb_text = "Our guest, a narcotics officer, is caught in a murder with members of the police."   # words the theater filter would cut
    with_tmdb = story.film_html(h, 1, 1, cfg, synopsis=tmdb_text)
    assert tmdb_text in with_tmdb and "border town" not in with_tmdb             # TMDB's text, as written
    without = story.film_html(h, 1, 1, cfg)
    assert "A noir classic set in a border town." in without and "$5" not in without
    cfg["story"]["synopsis"] = "theater"
    assert "border town" in story.film_html(h, 1, 1, cfg, synopsis=tmdb_text)

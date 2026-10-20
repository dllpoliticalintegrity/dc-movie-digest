import responses
from scripts.enrich.tmdb import API, classification_of, enrichment_for, known_id_updates, poster_for, title_matches


def test_title_matching_is_strict_but_tolerant_of_punctuation():
    assert title_matches("Ken Russell's The Devils", "Ken Russell’s The Devils")
    assert title_matches("Heat", "Heat")
    assert not title_matches("Heat", "Heat 2")
    assert not title_matches("Chinatown", "Chinatown Nights")


@responses.activate
def test_enrichment_always_carries_the_tmdb_poster_and_fills_gaps():
    responses.get(f"{API}/search/movie", json={"results": [
        {"id": 500, "title": "Chinatown", "release_date": "1974-06-20", "poster_path": "/x.jpg"},
    ]})
    responses.get(f"{API}/movie/500/credits", json={"crew": [{"job": "Director", "name": "Roman Polanski"}, {"job": "Editor", "name": "Sam"}]})
    bare = {"id": "1", "title": "Chinatown", "film_year": None, "director": None, "poster_url": None}
    assert enrichment_for(bare, "k") == {
        "tmdb_id": 500, "tmdb_poster": "https://image.tmdb.org/t/p/w342/x.jpg", "film_year": 1974,
        "poster_url": "https://image.tmdb.org/t/p/w342/x.jpg", "director": "Roman Polanski",
    }
    # a fully listed film (Alamo, Avalon) still gets the TMDB poster, and nothing else is touched
    full = {"id": "2", "title": "Chinatown", "film_year": 1974, "director": "Roman Polanski", "poster_url": "https://theater/still.jpg"}
    assert enrichment_for(full, "k") == {"tmdb_id": 500, "tmdb_poster": "https://image.tmdb.org/t/p/w342/x.jpg"}


@responses.activate
def test_without_the_poster_column_the_poster_is_left_out():
    responses.get(f"{API}/search/movie", json={"results": [{"id": 9, "title": "Heat", "release_date": "1995-12-15", "poster_path": "/h.jpg"}]})
    row = {"id": "3", "title": "Heat", "film_year": 1995, "director": "Michael Mann", "poster_url": "x"}
    assert enrichment_for(row, "k", with_poster_column=False) == {"tmdb_id": 9}


@responses.activate
def test_no_match_is_recorded_as_zero():
    responses.get(f"{API}/search/movie", json={"results": [{"id": 9, "title": "Something Else"}]})
    assert enrichment_for({"id": "3", "title": "Obscure Short", "film_year": None}, "k") == {"tmdb_id": 0}


@responses.activate
def test_poster_backfill_for_an_already_matched_film():
    responses.get(f"{API}/movie/3767", json={"id": 3767, "poster_path": "/gilda.jpg"})
    responses.get(f"{API}/movie/1", status=404)
    assert poster_for(3767, "k") == "https://image.tmdb.org/t/p/w342/gilda.jpg"
    assert poster_for(1, "k") is None


def test_a_theater_supplied_tmdb_id_fills_gaps_only():
    details = {"id": 1117898, "release_date": "2026-11-06", "poster_path": "/cat26.jpg"}
    poster = "https://image.tmdb.org/t/p/w342/cat26.jpg"
    rows = [
        {"id": "a", "film_year": None, "director": None, "poster_url": None, "tmdb_poster": None},
        # a year and poster already there (stated by the theater) are kept
        {"id": "b", "film_year": 2025, "director": "x", "poster_url": "https://theater/p.jpg", "tmdb_poster": "https://other.jpg"},
    ]
    assert known_id_updates(rows, details, director="Alessandro Carloni") == [
        (["a"], {"film_year": 2026}),
        (["a"], {"tmdb_poster": poster}),
        (["a"], {"poster_url": poster}),
        (["a"], {"director": "Alessandro Carloni"}),
    ]
    assert known_id_updates(rows[1:], details) == []
    assert known_id_updates(rows[:1], details, with_poster_column=False) == [
        (["a"], {"film_year": 2026}), (["a"], {"poster_url": poster}),
    ]


def test_classification_takes_genres_and_the_us_theatrical_rating():
    details = {
        "genres": [{"id": 16, "name": "Animation"}, {"id": 10751, "name": "Family"}],
        "release_dates": {"results": [
            {"iso_3166_1": "GB", "release_dates": [{"type": 3, "certification": "U"}]},
            {"iso_3166_1": "US", "release_dates": [{"type": 4, "certification": "PG-13"}, {"type": 3, "certification": "PG"}, {"type": 1, "certification": ""}]},
        ]},
    }
    assert classification_of(details) == (["Animation", "Family"], "PG")
    assert classification_of({"genres": [{"name": "Horror"}]}) == (["Horror"], None)
    only_digital = {"genres": [], "release_dates": {"results": [{"iso_3166_1": "US", "release_dates": [{"type": 4, "certification": "R"}]}]}}
    assert classification_of(only_digital) == ([], "R")

import responses
from scripts.enrich.tmdb import API, enrichment_for, title_matches


def test_title_matching_is_strict_but_tolerant_of_punctuation():
    assert title_matches("Ken Russell's The Devils", "Ken Russell’s The Devils")
    assert title_matches("Heat", "Heat")
    assert not title_matches("Heat", "Heat 2")
    assert not title_matches("Chinatown", "Chinatown Nights")


@responses.activate
def test_enrichment_fills_missing_fields_only():
    responses.get(f"{API}/search/movie", json={"results": [
        {"id": 500, "title": "Chinatown", "release_date": "1974-06-20", "poster_path": "/x.jpg"},
    ]})
    responses.get(f"{API}/movie/500/credits", json={"crew": [{"job": "Director", "name": "Roman Polanski"}, {"job": "Editor", "name": "Sam"}]})
    row = {"id": "1", "title": "Chinatown", "film_year": None, "director": None, "poster_url": None}
    assert enrichment_for(row, "k") == {"tmdb_id": 500, "film_year": 1974, "poster_url": "https://image.tmdb.org/t/p/w342/x.jpg", "director": "Roman Polanski"}
    row2 = {"id": "2", "title": "Chinatown", "film_year": 1974, "director": "Roman Polanski", "poster_url": None}
    assert enrichment_for(row2, "k") == {"tmdb_id": 500, "poster_url": "https://image.tmdb.org/t/p/w342/x.jpg"}


@responses.activate
def test_no_match_is_recorded_as_zero():
    responses.get(f"{API}/search/movie", json={"results": [{"id": 9, "title": "Something Else"}]})
    assert enrichment_for({"id": "3", "title": "Obscure Short", "film_year": None}, "k") == {"tmdb_id": 0}

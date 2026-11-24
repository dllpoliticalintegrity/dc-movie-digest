import responses
from scripts.instagram import posters
from scripts.instagram.lineup import Entry, Stop


def entry(**row):
    base = {"title": "Network", "start_at": "2026-11-24T18:30:00+00:00", "theater": "afi-silver"}
    base.update(row)
    return Entry(title=base["title"], year=1976, stops=[Stop("afi-silver", [base])])


def test_tmdb_path():
    assert posters.tmdb_path("https://image.tmdb.org/t/p/w342/Ap8Qw.jpg") == "/Ap8Qw.jpg"
    assert posters.tmdb_path("https://img-assets.drafthouse.com/images/x.jpg") is None
    assert posters.tmdb_path(None) is None


@responses.activate
def test_poster_is_downloaded_once_at_the_larger_size(tmp_path):
    responses.add(responses.GET, "https://image.tmdb.org/t/p/w780/abc.jpg", body=b"x" * 9000, content_type="image/jpeg")
    e = entry(tmdb_poster="https://image.tmdb.org/t/p/w342/abc.jpg")
    f = posters.poster_file(e, tmp_path, api_key="")
    assert f == tmp_path / "abc.jpg" and f.stat().st_size == 9000
    assert posters.poster_file(e, tmp_path, api_key="") == f
    assert len(responses.calls) == 1


@responses.activate
def test_no_poster_without_a_match(tmp_path):
    assert posters.poster_file(entry(), tmp_path, api_key="") is None            # nothing on record, no key
    responses.add(responses.GET, "https://api.themoviedb.org/3/search/movie", json={"results": [{"title": "Something Else", "poster_path": "/no.jpg"}]})
    assert posters.poster_file(entry(), tmp_path, api_key="k") is None           # a search hit that is another film
    responses.add(responses.GET, "https://image.tmdb.org/t/p/w780/gone.jpg", status=404)
    assert posters.poster_file(entry(tmdb_poster="https://image.tmdb.org/t/p/w342/gone.jpg"), tmp_path, api_key="") is None


@responses.activate
def test_search_by_title_and_year_when_the_site_has_no_poster(tmp_path):
    responses.add(responses.GET, "https://api.themoviedb.org/3/search/movie", json={"results": [{"title": "Network", "poster_path": "/net.jpg"}]})
    responses.add(responses.GET, "https://image.tmdb.org/t/p/w780/net.jpg", body=b"x" * 9000, content_type="image/jpeg")
    assert posters.poster_file(entry(), tmp_path, api_key="k") == tmp_path / "net.jpg"
    assert "year=1976" in responses.calls[0].request.url


@responses.activate
def test_thumbnails_are_small_cached_apart_and_only_for_films_with_a_poster(tmp_path):
    responses.add(responses.GET, "https://image.tmdb.org/t/p/w342/abc.jpg", body=b"x" * 9000, content_type="image/jpeg")
    with_poster, without = entry(tmdb_poster="https://image.tmdb.org/t/p/w342/abc.jpg"), entry(title="Late Autumn")
    thumbs = posters.thumbnails([with_poster, with_poster, without], tmp_path, api_key="")
    assert thumbs == {with_poster.key: tmp_path / "w342" / "abc.jpg"}
    assert len(responses.calls) == 1

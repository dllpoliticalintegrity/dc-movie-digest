import json
from pathlib import Path
from scripts.data_import.angelika import run as ang
from scripts.data_import.angelika.run import AngelikaSource, clean_title, parse_day, series_index

FX = Path("tests/fixtures/angelika")
MOSAIC = "0000000006"


def _load(name):
    return json.loads(FX.joinpath(name).read_text())


def _rows():
    series = series_index(_load(f"films-{MOSAIC}-initial.json"))
    return (parse_day(_load(f"films-{MOSAIC}-2026-10-24.json"), MOSAIC, series)
            + parse_day(_load(f"films-{MOSAIC}-2026-10-30.json"), MOSAIC, series))


def _payloads(title):
    src = AngelikaSource()
    return [e["payload"] for r in _rows() for e in src.extract(r) if e["payload"]["title"] == title]


def test_series_come_from_every_list_in_the_initial_response():
    s = series_index(_load(f"films-{MOSAIC}-initial.json"))
    assert s["the-lighthouse-2019"] == "Classics in Black & White"            # nowShowing
    assert s["psycho"] == "Hitchcocktober"                                    # advanceTicket, title-cased
    assert s["ghostbusters"] == "Halloween Series"                            # comingSoon
    assert "sense-and-sensibility-2026" not in s


def test_titles_lose_year_print_and_note():
    assert clean_title("THE LIGHTHOUSE (2019)") == ("The Lighthouse", 2019, None, None)
    assert clean_title("LA BOLA NEGRA in 35MM") == ("La Bola Negra", None, "35mm", None)
    assert clean_title("WILD AT HEART (NEW RESTORATION)") == ("Wild at Heart", None, None, "New restoration")
    assert clean_title("MEGALOPOLIS (LIVESTREAM Q&A)") == ("Megalopolis", None, None, "Livestream Q&A")
    assert clean_title("AVENGERS: DOOMSDAY ") == ("Avengers: Doomsday", None, None, None)


def test_extract_builds_screenings():
    rows = _rows()
    assert len(rows) == 17
    [ghost] = _payloads("Ghostbusters")
    assert ghost["theater"] == "angelika-mosaic" and ghost["series"] == "Halloween Series"
    assert ghost["start_at"].startswith("2026-10-24T") and ghost["start_at"].endswith("-04:00")
    assert ghost["url"] == "https://angelikafilmcenter.com/mosaic/movies/details/ghostbusters"
    bola = _payloads("La Bola Negra")
    assert len(bola) == 4 and {p["format"] for p in bola} == {"35mm"}
    [wild] = _payloads("Wild at Heart")
    assert wild["description"] == "New restoration"
    [mega] = _payloads("Megalopolis")
    assert mega["description"] == "Livestream Q&A"                            # not doubled by the "Virtual Q&A" show type
    assert {p["description"] for p in _payloads("Possible Love")} == {"English subtitles"}
    wicker = _payloads("Wicker")
    assert [p["cost_text"] for p in wicker].count("Sold out") == 1
    assert all(p["runtime_min"] and p["end_at"] for p in wicker)
    ids = [e["external_id"] for r in rows for e in AngelikaSource().extract(r)]
    assert len(ids) == len(set(ids)) == len(rows)


def test_union_market_maps_to_its_own_theater_and_path():
    [row] = parse_day(_load(f"films-{MOSAIC}-2026-10-30.json"), "0000000007", {})[:1]
    p = AngelikaSource().extract(row)[0]["payload"]
    assert p["theater"] == "angelika-union-market"
    assert p["url"].startswith("https://angelikafilmcenter.com/dc/movies/details/")


def test_fetch_gets_a_token_then_one_initial_and_one_call_per_day(monkeypatch):
    calls = []

    class Resp:
        def __init__(self, data):
            self._data = data

        def json(self):
            return self._data

    def fake_get(url, headers=None, params=None, **kw):
        calls.append((url, dict(params or {}), headers.get("Authorization")))
        if url.endswith("/settings/6"):
            return Resp({"data": {"settings": {"token": "tok"}}})
        if params["status"] == "getShows":
            return Resp(_load(f"films-{MOSAIC}-initial.json"))
        return Resp(_load(f"films-{MOSAIC}-2026-10-24.json"))

    monkeypatch.setattr(ang.http, "get", fake_get)
    monkeypatch.setattr(ang, "DAYS_AHEAD", 3)
    rows = AngelikaSource().fetch()
    assert calls[0][0].endswith("/settings/6") and calls[0][2] is None
    assert all(c[2] == "Bearer tok" for c in calls[1:])
    assert len(calls) == 1 + 2 * (1 + 3)                                      # token, then per cinema: initial + 3 days
    assert {r["cinema_id"] for r in rows} == {"0000000006", "0000000007"}
    assert len({c[1]["selectedDate"] for c in calls if c[1].get("status") == "nowShowing"}) == 3


def test_placeholder_directors_are_dropped():
    src = AngelikaSource()
    row = {"cinema_id": MOSAIC, "showtime_id": "9", "movie_slug": "top-secret", "title": "TOP SECRET CINEMA: OCTOBER 19",
           "date_time": "2026-10-19T23:00:00-04", "show_type": "Standard", "runtime": "95"}
    for placeholder in ("TBD", "N/A", " tba "):
        assert src.extract(dict(row, director=placeholder))[0]["payload"]["director"] is None
    assert src.extract(dict(row, director="Robert Eggers"))[0]["payload"]["director"] == "Robert Eggers"


def test_reruns_get_a_series_and_first_run_bookings_their_year():
    src = AngelikaSource()
    base = {"cinema_id": MOSAIC, "showtime_id": "1", "movie_slug": "x", "date_time": "2026-11-06T19:00:00-05",
            "show_type": "Standard", "runtime": "90", "release_date": "2026-11-06"}
    first_run = src.extract(dict(base, title="THE CAT IN THE HAT"))[0]["payload"]
    assert first_run["series"] is None and first_run["film_year"] == 2026          # not left to a title search
    classic = src.extract(dict(base, title="THE MISFITS", series="100 Years of Marilyn Monroe"))[0]["payload"]
    assert classic["series"] == "100 Years of Marilyn Monroe" and classic["film_year"] is None
    restored = src.extract(dict(base, title="WILD AT HEART (NEW RESTORATION)"))[0]["payload"]
    assert restored["series"] == "Re-release" and restored["film_year"] is None
    qa = src.extract(dict(base, title="KRATOM: SIDE EFFECTS MAY INCLUDE", show_type="Q&A to follow the screening"))[0]["payload"]
    assert qa["series"] == "Q&A"
    dated = src.extract(dict(base, title="THE LIGHTHOUSE (2019)"))[0]["payload"]
    assert dated["film_year"] == 2019

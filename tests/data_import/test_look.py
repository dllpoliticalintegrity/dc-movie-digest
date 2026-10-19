import json
from pathlib import Path
import pytest
from scripts.data_import.look import run as look
from scripts.data_import.look.run import LookSource, parse_day, tidy_title

FX = Path("tests/fixtures/look")


def _rows():
    return parse_day(json.loads(FX.joinpath("showings-272.json").read_text()), "272")


def _by_title(rows):
    src = LookSource()
    return {e["payload"]["title"]: e["payload"] for r in rows for e in src.extract(r)}


def test_skips_private_parties_and_sports():
    rows = _rows()
    got = _by_title(rows)
    assert len(rows) == 8 and len(got) == 6
    assert not any(t.startswith(("Private Movie Party", "UFC")) for t in got)


def test_title_classes_and_badges_become_series():
    got = _by_title(_rows())
    assert got["Clue"]["series"] == "Flashback Cinema"
    assert got["A Nightmare on Elm Street"]["series"] == "Fright Nights"
    met = next(p for t, p in got.items() if t.startswith("The Metropolitan Opera"))
    assert met["series"] == "Met Opera" and met["film_year"] == 2026
    assert got["Street Fighter"]["series"] is None                            # first-run: hidden by the multiplex filter
    assert got["Practical Magic 2"]["description"] == "Open captions"


def test_encore_suffix_becomes_a_note_and_times_are_eastern():
    got = _by_title(_rows())
    end = got["Avengers Endgame"]
    assert end["description"] == "Encore screening"
    assert end["tmdb_id"] == 299534 and end["film_year"] is None              # the 2019 film; enrichment fills the year
    assert got["Clue"]["tmdb_id"] is None
    sf = got["Street Fighter"]
    assert sf["theater"] == "look-tysons" and sf["url"] == "https://www.lookcinemas.com/tysons/movie/street-fighter"
    assert sf["start_at"].endswith("-04:00") and sf["end_at"] and sf["runtime_min"]


def test_badges_for_format_free_and_sold_out():
    src = LookSource()
    base = {"site_id": "271", "showing_id": "1", "time": "2026-10-24T23:00:00Z", "published": True, "private": False,
            "title": "Lawrence Of Arabia", "url_slug": "lawrence-of-arabia", "title_class": "561", "runtime": 228}
    p = src.extract(dict(base, badges=["2217", "2218"], seats_remaining=40))[0]["payload"]
    assert p["theater"] == "look-reston" and p["title"] == "Lawrence of Arabia"
    assert p["format"] == "70mm" and p["cost_text"] == "Free" and p["series"] is None
    assert p["start_at"] == "2026-10-24T19:00:00-04:00"
    p = src.extract(dict(base, badges=["2272"], seats_remaining=0))[0]["payload"]
    assert p["series"] == "Flashback Cinema" and p["cost_text"] == "Sold out"
    assert src.extract(dict(base, badges=[], published=False)) == []


def test_tidy_title():
    assert tidy_title("Heart Of The Beast") == ("Heart of the Beast", False)
    assert tidy_title("Ramayana: Rise Of A Legend") == ("Ramayana: Rise of a Legend", False)
    assert tidy_title("BTS Live Viewing (Encore)") == ("BTS Live Viewing", True)
    assert tidy_title("The Metropolitan Opera: Carmen Encore") == ("The Metropolitan Opera: Carmen Encore", False)


def test_graphql_errors_fail_the_run(monkeypatch):
    class Resp:
        ok = True

        def raise_for_status(self):
            pass

        def json(self):
            return {"errors": [{"message": "You do not have permission to perform this action."}]}

    monkeypatch.setattr(look.requests, "post", lambda *a, **k: Resp())
    with pytest.raises(RuntimeError, match="permission"):
        look.post_day("271", "2026-10-24", sleep=lambda s: None)

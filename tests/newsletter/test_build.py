from datetime import date, datetime, timedelta
import pytz
from scripts.newsletter.build import (
    ET, build_issue, group_films, render_html, render_markdown, showtimes_line,
)

WEEK = date(2026, 10, 15)   # a Thursday


def at(day_offset: int, hour: int, minute: int = 0) -> str:
    d = ET.localize(datetime.combine(WEEK + timedelta(days=day_offset), datetime.min.time())).replace(hour=hour, minute=minute)
    return d.isoformat()


def row(id_, title, start, theater="afi-silver", **extra):
    base = {"id": id_, "title": title, "film_year": None, "director": None, "runtime_min": None, "format": None,
            "series": None, "description": None, "poster_url": None, "tmdb_poster": None, "start_at": start,
            "theater": theater, "url": None}
    base.update(extra)
    return base


ROWS = [
    # a 35mm print in a real series at AFI: the top pick
    row("a1", "Gilda", at(1, 19), film_year=1946, format="35mm", series="Noir City DC 2026", director="Charles Vidor",
        runtime_min=110, tmdb_poster="https://image.tmdb.org/t/p/w342/g.jpg", description="Rita Hayworth. Watch the Trailer Put the blame on Mame."),
    row("a2", "Gilda", at(2, 14), film_year=1946, format="35mm", series="Noir City DC 2026"),
    # three more Noir City films: only two Noir City picks may appear
    row("n1", "Laura", at(1, 21), film_year=1944, series="Noir City DC 2026"),
    row("n2", "Detour", at(2, 21), film_year=1945, series="Noir City DC 2026"),
    row("n3", "Out of the Past", at(3, 21), film_year=1947, series="Noir City DC 2026"),
    # AFI's catch-all label is not a series
    row("r1", "Other Mommy", at(0, 19), film_year=2026, series="New Releases"),
    # a run of 16 showtimes across the week at one theater
    *[row(f"d{i}", "The Devils", at(i // 3 + 1, 18 + (i % 3) * 2), film_year=1971, format="35mm") for i in range(16)],
    # the same film listed without a year at another theater folds into the dated one
    row("d-suns", "The Devils", at(2, 22), theater="suns-cinema"),
    # multiplex: a repertory booking (kept) and a plain new release (dropped)
    row("m1", "Psycho II", at(0, 19), theater="regal-gallery-place", film_year=1983, series="Repertory"),
    row("m2", "Resident Evil", at(0, 19), theater="regal-gallery-place", film_year=2026),
    # outside the window
    row("x1", "Heat", at(7, 19), film_year=1995, format="35mm"),
    row("x2", "Chinatown", at(-1, 19), film_year=1974, format="35mm"),
]


def test_window_and_multiplex_rules():
    issue = build_issue(ROWS, WEEK)
    titles = {f.title for f in issue.films}
    assert "Heat" not in titles and "Chinatown" not in titles       # outside Thu–Wed
    assert "Psycho II" in titles and "Resident Evil" not in titles  # multiplex: specials only
    assert issue.week_end == WEEK + timedelta(days=6)
    assert issue.title == "This week at the movies: October 15–21"


def test_year_less_listing_folds_into_the_dated_film():
    films = {f.title: f for f in group_films(ROWS)}
    devils = films["The Devils"]
    assert devils.year == 1971 and len(devils.showtimes) == 17
    assert devils.theaters == ["afi-silver", "suns-cinema"]


def test_picks_rank_prints_first_and_cap_each_series():
    issue = build_issue(ROWS, WEEK)
    picks = [f.title for f in issue.picks]
    assert picks[:2] == ["Gilda", "The Devils"]                     # 35mm, old, (series), repertory house
    assert sum(1 for f in issue.picks if f.programme == "Noir City DC 2026") == 2
    assert "Other Mommy" in picks                                   # still a film of the week, just last


def test_generic_labels_are_not_series():
    issue = build_issue(ROWS, WEEK)
    assert set(issue.by_series) == {"Noir City DC 2026"}
    assert [f.title for f in issue.on_film] == ["The Devils", "Gilda"]   # chronological: Fri 6pm, Fri 7pm


def test_showtimes_line_summarises_long_runs():
    films = {f.title: f for f in group_films(ROWS)}
    assert showtimes_line(films["Gilda"]) == "Fri 7pm, Sat 2pm at AFI Silver"
    assert showtimes_line(films["The Devils"]) == "Fri–Wed, 16 showtimes at AFI Silver · Sat 10pm at Suns Cinema"
    assert showtimes_line(films["Gilda"], WEEK + timedelta(days=1)) == "7pm at AFI Silver"


def test_markdown_has_the_sections_posters_and_links():
    issue = build_issue(ROWS, WEEK)
    md = render_markdown(issue, "https://damovies.org")
    assert md.startswith("*7 films on 3 screens around DC, 24 showtimes.*")
    assert "## Picks of the week" in md and "## On film" in md and "## Series and special events" in md and "## Day by day" in md
    assert "[![Gilda (1946)](https://image.tmdb.org/t/p/w342/g.jpg)](https://damovies.org/screening/a1)" in md
    assert "dir. Charles Vidor · 110 min · 35mm · Noir City DC 2026" in md
    assert "Watch the Trailer" not in md and "Put the blame on Mame." in md
    assert "https://damovies.org/week/2026-10-15" in md
    assert "**Friday, October 16**" in md
    html = render_html(issue)
    assert "<h2>Picks of the week</h2>" in html and '<img alt="Gilda (1946)"' in html


def test_empty_week():
    issue = build_issue([], WEEK)
    assert issue.films == [] and issue.picks == []
    assert "## Day by day" in render_markdown(issue)

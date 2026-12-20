from datetime import date, datetime, timedelta
from scripts.newsletter.build import (
    ET, build_issue, day_heading, display_name, film_line, group_films, render_email_html, render_html, render_markdown, where,
)

START = date(2026, 10, 16)   # a Friday; the issue runs through Sunday the 25th


def at(day_offset: int, hour: int, minute: int = 0) -> str:
    d = ET.localize(datetime.combine(START + timedelta(days=day_offset), datetime.min.time())).replace(hour=hour, minute=minute)
    return d.isoformat()


def row(id_, title, start, theater="afi-silver", **extra):
    base = {"id": id_, "title": title, "film_year": None, "runtime_min": None, "format": None, "series": None,
            "cost_text": None, "start_at": start, "theater": theater, "url": None}
    base.update(extra)
    return base


ROWS = [
    # a run across the whole window at AFI: a Weekly Special
    *[row(f"d{i}", "The Devils", at(i, 19), film_year=1971, format="35mm", url="https://silver.afi.com/movies/detail/1") for i in range(10)],
    # the same film listed without a year elsewhere folds into the dated one
    row("d-suns", "The Devils", at(2, 22), theater="suns-cinema"),
    # a Fathom re-release at three chains (two days): a Weekly Special by theater count
    row("p1", "Pan's Labyrinth", at(0, 19), theater="regal-gallery-place", film_year=2006, series="Fathom Events", url="https://regal/p"),
    row("p2", "Pan's Labyrinth", at(0, 19), theater="amc-georgetown", film_year=2006, series="Fathom Events"),
    row("p3", "Pan's Labyrinth", at(3, 19), theater="alamo-dc", film_year=2006, series="Fathom Events"),
    # weekend one-offs
    row("g1", "Gilda", at(0, 19), film_year=1946, series="Noir City DC 2026", url="https://silver.afi.com/movies/detail/2"),
    row("g2", "Gilda", at(1, 14), film_year=1946, series="Noir City DC 2026", url="https://silver.afi.com/movies/detail/2"),
    row("m1", "Mean Girls", at(1, 21), theater="alamo-dc", film_year=2004, series="Movie Party", url="https://drafthouse/mg"),
    row("t1", "Tenet", at(2, 18), theater="alamo-crystal-city", film_year=2020, url="https://drafthouse/t"),
    row("z1", "Zootopia 2", at(0, 20), theater="avalon", film_year=2026, cost_text="Free"),
    # a 27-minute IMAX documentary running daily: left out
    *[row(f"f{i}", "To Fly!", at(i, 11), theater="lockheed-martin-imax", film_year=1976, runtime_min=27) for i in range(10)],
    # an AFI title on three days: not a run, so it is a daily entry, not a special
    *[row(f"k{i}", "King Creole", at(i + 1, 17), film_year=1958, series="Noir City DC 2026") for i in (0, 2, 4)],
    # next week
    row("h1", "Halloween", at(5, 21), theater="bethesda-row", film_year=1978, url="https://landmark/h"),
    row("x1", "The Thing", at(9, 19), theater="alamo-dc", film_year=1982, series="EPIC Sunday"),
    row("x2", "The Thing", at(9, 21), theater="suns-cinema", film_year=1982),
    # a plain new release at an indie: left out; a plain new release at a multiplex: left out
    row("n1", "Other Mommy", at(0, 19), theater="avalon", film_year=2026),
    row("n2", "Other Mommy", at(0, 19), theater="regal-gallery-place", film_year=2026),
    # outside the window
    row("o1", "Heat", at(10, 19), film_year=1995, format="35mm"),
    row("o2", "Chinatown", at(-1, 19), film_year=1974, format="35mm"),
]


def test_window_and_what_makes_the_cut():
    issue = build_issue(ROWS, START)
    titles = {f.title for f in issue.films}
    assert "Heat" not in titles and "Chinatown" not in titles
    assert "Other Mommy" in titles                       # at the Avalon it is a film of the window…
    listed = {f.title for fs in list(issue.weekend.values()) + list(issue.next_week.values()) for f in fs} | {f.title for f in issue.specials}
    assert "Other Mommy" not in listed                   # …but a plain new release is not listed
    assert issue.end == date(2026, 10, 25)
    assert issue.title == "Movies in DC: October 16–25"


def test_specials_are_runs_or_wide_releases():
    issue = build_issue(ROWS, START)
    assert [f.title for f in issue.specials] == ["The Devils", "Pan's Labyrinth"]
    assert "To Fly!" not in {f.title for f in issue.films if f.runtime_min and f.runtime_min < 60 and f in issue.specials}
    assert all(f.title != "To Fly!" for fs in list(issue.weekend.values()) + list(issue.next_week.values()) for f in fs)
    devils = issue.specials[0]
    assert devils.year == 1971 and len(devils.showtimes) == 11      # the year-less Suns listing folded in


def test_weekend_and_next_week_split_at_monday():
    issue = build_issue(ROWS, START)
    assert [d.day for d in issue.weekend] == [16, 17, 18]
    assert [d.day for d in issue.next_week] == [19, 21, 25]
    assert [f.title for f in issue.weekend[date(2026, 10, 16)]] == ["Gilda", "Zootopia 2"]
    assert [f.title for f in issue.weekend[date(2026, 10, 17)]] == ["Gilda", "King Creole", "Mean Girls"]
    assert [f.title for f in issue.weekend[date(2026, 10, 18)]] == ["Tenet"]
    assert [f.title for f in issue.next_week[date(2026, 10, 25)]] == ["The Thing"]


def test_theater_names_as_the_digest_writes_them():
    assert display_name("regal-gallery-place") == "Regal" and display_name("amc-georgetown") == "AMC"
    assert display_name("alamo-crystal-city") == "Alamo" and display_name("afi-silver") == "AFI Silver"
    assert display_name("lockheed-martin-imax") == "Air and Space Museum IMAX"
    films = {f.title: f for f in group_films(ROWS)}
    assert where(films["Pan's Labyrinth"]) == "Lots of Theaters"
    assert where(films["Pan's Labyrinth"], START) == "Regal and AMC"      # the same chain counts once
    assert where(films["The Thing"]) == "Alamo and Suns Cinema"
    assert where(films["The Devils"], START) == "AFI Silver"


def test_film_lines():
    films = {f.title: f for f in group_films(ROWS)}
    assert film_line(films["Gilda"], START) == "- [Gilda](https://silver.afi.com/movies/detail/2) @ AFI Silver"
    assert film_line(films["The Devils"]) == "- [The Devils (35mm)](https://silver.afi.com/movies/detail/1) @ AFI Silver and Suns Cinema"
    assert film_line(films["Zootopia 2"], START) == "- [Zootopia 2 (free!)](https://damovies.org/week/2026-10-16) @ Avalon"
    assert film_line(films["Pan's Labyrinth"]) == "- [Pan's Labyrinth](https://damovies.org/week/2026-10-16) @ Lots of Theaters"
    assert day_heading(START) == "Friday, 10/16"


def test_markdown_is_short_and_in_the_digest_format():
    issue = build_issue(ROWS, START)
    md = render_markdown(issue, "https://damovies.org", "dcmoviedigest@gmail.com")
    assert md.startswith("# Weekly Specials\n\n- [The Devils (35mm)]")
    assert "# This Weekend:\n\n## Friday, 10/16\n\n- [Gilda]" in md
    assert "# Next Week:\n\n## Monday, 10/19\n\n- [King Creole](https://damovies.org/week/2026-10-19) @ AFI Silver" in md
    assert "## Wednesday, 10/21\n\n- [King Creole](https://damovies.org/week/2026-10-21) @ AFI Silver\n- [Halloween](https://landmark/h) @ Bethesda Row" in md
    assert "## Sunday, 10/25\n\n- [The Thing](https://damovies.org/week/2026-10-25) @ Alamo and Suns Cinema" in md
    assert md.rstrip().endswith("Send me a note at dcmoviedigest@gmail.com!")
    assert "showtime" not in md.lower().replace("every showtime, with filters", "")   # no times in the body
    assert len(md) < 1500
    assert issue.subtitle == "The Devils, Pan's Labyrinth, Gilda, and much more..."


def test_empty_window():
    issue = build_issue([], START)
    assert issue.films == [] and issue.specials == [] and issue.weekend == {}
    assert issue.subtitle == "The week's screenings around DC."
    assert "Every showtime" in render_markdown(issue)


def test_specials_are_capped_and_the_rest_go_daily():
    rows = list(ROWS)
    for n in range(8):   # eight more week-long AFI runs
        rows += [row(f"r{n}-{i}", f"Run {n}", at(i, 20 + (n % 2)), film_year=1960 + n, url=f"https://afi/{n}") for i in range(10)]
    issue = build_issue(rows, START)
    assert len(issue.specials) == 6
    assert issue.specials[0].title == "The Devils"                           # the print leads
    listed_daily = {f.title for fs in list(issue.weekend.values()) + list(issue.next_week.values()) for f in fs}
    overflow = {f"Run {n}" for n in range(8)} - {f.title for f in issue.specials}
    assert overflow & listed_daily                                          # the rest go into the daily lists…
    for fs in list(issue.weekend.values()) + list(issue.next_week.values()):
        assert sum(1 for f in fs if f.theaters == ["afi-silver"]) <= 2       # …two AFI films a day at most


def test_titles_are_unescaped():
    [f] = group_films([row("j", "DR. JEKYLL &amp; SISTER HYDE", at(0, 21), theater="suns-cinema", film_year=1971)])
    assert film_line(f, START).startswith("- [DR. JEKYLL & SISTER HYDE]")


def test_email_html_is_compact_with_one_film_per_line():
    issue = build_issue(ROWS, START)
    html = render_email_html(issue, "https://damovies.org", "dcmoviedigest@gmail.com")
    assert html.count("<ul>") == 0 and html.count("<li>") == 0
    # the card's own background and text color, inline, so no template or dark
    # mail client can leave the body dark-on-dark; one HTML block, no blank lines
    assert html.startswith('<div style="background:#fbf7ee;color:#222018;padding:4px 0 8px 0;">\n<p style="margin:26px 0 0 0;font-family:\'JetBrains Mono\'')
    assert html.rstrip().endswith("</div>") and "\n\n" not in html
    # a mono crimson kicker and an amber rule per section
    assert 'color:#c1121f;">Weekly Specials</p>' in html and 'color:#c1121f;">This Weekend</p>' in html
    # section titles and day headings in bold (700: mail clients fall back to normal weight for 600)
    assert html.count("font-size:11px;line-height:1.4;font-weight:700;letter-spacing:.2em;") == 3
    assert "font-size:12px;line-height:1.4;font-weight:700;letter-spacing:.12em;" in html and "font-weight:600" not in html
    assert html.count('background:#f2b134;margin:4px 0 12px 0') == 3   # specials, this weekend, next week
    # one serif line per film: linked title, badges, the theater in small mono
    assert '<h3 style="margin:16px 0 6px 0;font-family:\'JetBrains Mono\'' in html and ">Friday, 10/16</h3>" in html
    assert ('<a href="https://silver.afi.com/movies/detail/2" style="color:#141210;text-decoration:none;border-bottom:1px solid #f2b134;">Gilda</a>'
            '<span style="font-family:\'JetBrains Mono\',Menlo,Consolas,\'Courier New\',monospace;font-size:12px;color:#6b6457;"> &nbsp;@ AFI Silver</span></p>') in html
    assert '>Zootopia 2</a> <span style="display:inline-block;' in html and '>free</span>' in html
    assert '>The Devils</a> <span style="display:inline-block;' in html and '>35mm</span>' in html
    assert "Pan&#x27;s" not in html and "Pan's Labyrinth" in html
    assert "Send me a note at dcmoviedigest@gmail.com!</p>\n</div>" in html
    assert 'font-size:11px;line-height:1.5;color:#6b6457;">Every showtime' in html
    assert "<style" not in html and "<script" not in html


def test_preview_document_wraps_the_email_in_header_and_footer():
    issue = build_issue(ROWS, START)
    html = render_html(issue)
    assert html.startswith("<!doctype html>")
    assert 'src="https://damovies.org/newsletter/wordmark.png"' in html
    assert '<h1 class="subject">Movies in DC: October 16–25</h1>' in html
    assert 'color:#c1121f;">Weekly Specials</p>' in html
    assert "Unsubscribe" in html and "{{" not in html


def test_a_day_lists_at_most_eight_films_and_two_per_theater():
    from scripts.newsletter.build import PER_DAY, PER_THEATER, pick_for_day, Film
    day = START
    def film(title, *theaters):
        f = Film(title=title, year=1970)
        f.showtimes = [{"start_at": at(0, 19), "theater": t} for t in theaters]
        return f
    ranked = [film(f"AFI {i}", "afi-silver") for i in range(5)] + [film(f"Suns {i}", "suns-cinema") for i in range(3)]
    ranked += [film("Shared", "afi-silver", "bethesda-row"), film("Greenbelt", "old-greenbelt")]
    ranked += [film(f"Alamo {i}", "alamo-dc") for i in range(3)] + [film("Avalon", "avalon")]
    picked = [f.title for f in pick_for_day(ranked, day)]
    assert (PER_DAY, PER_THEATER) == (8, 2)
    assert picked == ["AFI 0", "AFI 1", "Suns 0", "Suns 1", "Shared", "Greenbelt", "Alamo 0", "Alamo 1"]


def test_weekend_edition_covers_friday_to_sunday():
    issue = build_issue(ROWS, START, 3, edition="weekend")
    assert issue.end == date(2026, 10, 18)
    assert issue.title == "Movies in DC this weekend: October 16–18"
    # a special plays every day of the weekend (The Devils) or at three theaters;
    # Pan's Labyrinth reaches its third theater only on Monday, so it is a Friday entry
    assert [f.title for f in issue.specials] == ["The Devils"]
    assert "Pan's Labyrinth" in {f.title for f in issue.weekend[date(2026, 10, 16)]}
    [(heading, days)] = issue.sections()
    assert heading == "This Weekend" and [d.day for d in days] == [16, 17, 18]
    md = render_markdown(issue, "https://damovies.org", "dcmoviedigest@gmail.com")
    assert md.startswith("# Weekend Specials\n\n- [The Devils (35mm)]")
    assert "# This Weekend:\n\n## Friday, 10/16\n\n- [Gilda]" in md and "Next Week" not in md
    assert "Monday" not in md and "Halloween" not in md
    html = render_email_html(issue)
    assert 'color:#c1121f;">Weekend Specials</p>' in html and 'color:#c1121f;">This Weekend</p>' in html
    assert html.count('background:#f2b134;margin:4px 0 12px 0') == 2


def test_week_edition_covers_monday_to_sunday_in_one_section():
    monday = START + timedelta(days=3)
    issue = build_issue(ROWS, monday, 7, edition="week")
    assert issue.end == date(2026, 10, 25)
    assert issue.title == "Movies in DC this week: October 19–25"
    assert [f.title for f in issue.specials] == ["The Devils"]          # a run of 4+ days
    [(heading, days)] = issue.sections()
    assert heading == "This Week" and [d.day for d in days] == [19, 21, 25]
    md = render_markdown(issue)
    assert md.startswith("# Weekly Specials\n")
    assert "# This Week:\n\n## Monday, 10/19\n\n- [King Creole]" in md
    assert "## Sunday, 10/25\n\n- [The Thing]" in md
    assert "This Weekend" not in md and "Next Week" not in md


def test_week_edition_started_on_a_sunday_still_has_one_section():
    issue = build_issue(ROWS, START + timedelta(days=2), 7, edition="week")
    [(heading, days)] = issue.sections()
    assert heading == "This Week" and min(days).day == 18


def test_unknown_edition_is_refused():
    try:
        build_issue(ROWS, START, edition="monthly")
    except ValueError as e:
        assert "monthly" in str(e)
    else:
        raise AssertionError("expected ValueError")

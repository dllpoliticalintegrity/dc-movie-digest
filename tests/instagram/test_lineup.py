from datetime import date, datetime, timedelta, timezone
from scripts.instagram import data
from pathlib import Path
from scripts.instagram.caption import LIMIT, build_caption, build_week_caption
from scripts.instagram.lineup import build_day, build_week, build_weekend, clean_director, load_config, restoration_label, weekend_of
from scripts.instagram.render import clocks, header_date, pick_badges, pick_html, row_where, slides, today_html, week_html, week_range, week_where
from scripts.newsletter.build import ET

DAY = date(2026, 11, 24)   # a Tuesday
CONFIG = load_config()


def at(day_offset: int, hour: int, minute: int = 0) -> str:
    return ET.localize(datetime.combine(DAY + timedelta(days=day_offset), datetime.min.time())).replace(hour=hour, minute=minute).isoformat()


def row(id_, title, start, theater="afi-silver", **extra):
    base = {"id": id_, "title": title, "film_year": None, "director": None, "runtime_min": None, "format": None,
            "series": None, "description": None, "tmdb_poster": None, "tmdb_id": None, "cost_text": None,
            "start_at": start, "theater": theater, "url": None, "updated_at": "2026-11-24T09:10:00+00:00"}
    base.update(extra)
    return base


ROWS = [
    # one day only, at a repertory house, with a poster
    row("t1", "Touch of Evil", at(0, 15, 30), theater="bethesda-row", film_year=1958, director="Orson Welles",
        series="Retro Replay: Noir-Vember", tmdb_poster="https://image.tmdb.org/t/p/w342/abc.jpg"),
    row("t2", "Touch of Evil", at(0, 19), theater="bethesda-row", film_year=1958, director="Orson Welles", series="Retro Replay: Noir-Vember"),
    # a restoration that also plays other days
    row("n1", "Network", at(0, 13, 30), film_year=1976, director="Sidney Lumet", description="50th Anniversary | 4K Restoration"),
    row("n2", "Network", at(2, 13, 30), film_year=1976, description="50th Anniversary | 4K Restoration"),
    # a new release: on 35mm at one theater (listed for the print), digital at another (not listed)
    *[row(f"r{i}", "I Play Rocky", at(i, 19, 15), theater="angelika-mosaic", film_year=2026, format="35mm") for i in range(3)],
    *[row(f"a{i}", "I Play Rocky", at(i, 18, 30), theater="alamo-dc", film_year=2026, format="digital") for i in range(3)],
    # a re-release at three multiplexes, all week
    *[row(f"b{t}{i}", "Blade II", at(i, 12), theater=t, film_year=2002, series="Repertory")
      for t in ("regal-laurel", "regal-majestic", "regal-kingstowne") for i in range(3)],
    # a new release with nothing special, a first-run multiplex showtime, a short, a sold-out show: none listed
    *[row(f"w{i}", "Wild Horse Nine", at(i, 20), theater="avalon", film_year=2026) for i in range(3)],
    row("h1", "The Hunger Games: Sunrise on the Reaping", at(0, 19), theater="amc-georgetown", film_year=2026),
    *[row(f"f{i}", "To Fly!", at(i, 10, 30), theater="lockheed-martin-imax", film_year=1976, runtime_min=27) for i in range(3)],
    row("s1", "The Garden", at(0, 21, 15), theater="suns-cinema", film_year=1990, cost_text="Sold out"),
    # a free museum screening of a film with no year or director on record
    row("g1", "Late Autumn", at(0, 14), theater="freer", cost_text="Free. Register in advance"),
]


def test_lineup_lists_repertory_films_in_time_order():
    post = build_day(ROWS, DAY, CONFIG)
    assert [e.title for e in post.entries] == ["Blade II", "Network", "Late Autumn", "Touch of Evil", "I Play Rocky"]
    rocky = post.entries[-1]
    assert [s.slug for s in rocky.stops] == ["angelika-mosaic"] and rocky.tag == "35mm"
    assert post.entries[0].where == "Regal · 3 theaters"
    assert post.entries[1].tag == "4K Restoration"
    assert post.entries[2].tag == "Free" and post.entries[2].year is None and post.entries[2].director is None


def test_pick_prefers_one_night_only_and_names_its_reason():
    post = build_day(ROWS, DAY, CONFIG)
    assert post.pick.title == "Touch of Evil" and post.pick_stop.slug == "bethesda-row"
    assert post.pick.score == 9 and "one_night_only +5" in post.pick_reason
    assert pick_badges(post.pick, post.pick_stop) == ["Today only"]


def test_pick_weights_are_configurable():
    cfg = load_config()
    cfg["pick"]["weights"]["film_print"] = 20
    assert build_day(ROWS, DAY, cfg).pick.title == "I Play Rocky"


def test_override_picks_a_listed_film_and_ignores_an_unknown_one():
    post = build_day(ROWS, DAY, CONFIG, {"title": "network"})
    assert post.pick.title == "Network" and post.pick_reason == "manual override"
    post = build_day(ROWS, DAY, CONFIG, {"title": "Casablanca"})
    assert post.pick.title == "Touch of Evil"
    assert any("Casablanca" in n for n in post.notes)


def test_no_post_without_data_for_the_day():
    assert "no screenings" in build_day([], DAY, CONFIG).skipped
    assert "no screenings" in build_day(ROWS, DAY + timedelta(days=40), CONFIG).skipped
    only_new = [r for r in ROWS if r["title"] == "Wild Horse Nine"]
    post = build_day(only_new + [row("x", "Wild Horse Nine", at(-1, 20), theater="avalon", film_year=2026)], DAY, CONFIG)
    assert post.pick is None and "lineup rule" in post.skipped


def test_stale_data_is_reported():
    now = datetime(2026, 11, 24, 13, 0, tzinfo=timezone.utc)
    assert data.stale_reason(ROWS, DAY, 20, now) is None
    old = [dict(r, updated_at="2026-11-22T09:10:00+00:00") for r in ROWS]
    assert "last refreshed 52 hours ago" in data.stale_reason(old, DAY, 20, now)


def test_restoration_only_from_the_theaters_wording():
    assert restoration_label({"description": "New 4K Restoration | 35th Anniversary"}) == "4K Restoration"
    assert restoration_label({"description": "Now restored in spectacular 4K, this visual feast"}) == "4K Restoration"
    assert restoration_label({"title": "WILD AT HEART (NEW RESTORATION)"}) == "New Restoration"
    assert restoration_label({"description": "A drama set during the restoration of the monarchy."}) is None
    assert restoration_label({"description": "recently restored by Undercrank Productions"}) is None


def test_director_cleanup():
    assert clean_director("David Lynch, from the novel by Barry Gifford") == "David Lynch"
    assert clean_director("Clyde Geronimi, Wilfred Jackson, Hamilton Luske") == "Clyde Geronimi, Wilfred Jackson + 1"
    assert clean_director("  ") is None


def test_templates_show_only_what_the_rows_hold():
    post = build_day(ROWS, DAY, CONFIG)
    html = pick_html(post.pick, post.pick_stop, DAY, CONFIG)
    assert header_date(DAY) == "TUE · NOV 24" and "TUE · NOV 24" in html
    assert "Touch of Evil" in html and "1958 · Dir. Orson Welles" in html
    assert "3:30 PM" in html and "7:00 PM" in html and "Bethesda Row" in html
    assert 'class="feature plain"' in html and "<img" not in html       # no poster file → typographic layout
    assert CONFIG["colors"]["accent"] in html

    free = next(e for e in post.entries if e.title == "Late Autumn")
    html = pick_html(free, free.best_stop, DAY, CONFIG)
    assert '<div class="meta"></div>' in html and "Dir." not in html      # no year, no director: none shown

    html = today_html(post.entries, DAY, CONFIG, page=1, pages=2)
    assert "1 / 2" in html and html.count('class="row"') == 5
    assert row_where(post.entries[3]) == "Bethesda Row · also 7:00 PM"


def test_slides_and_clocks():
    assert [len(s) for s in slides(list(range(14)), 6)] == [5, 5, 4]
    assert [len(s) for s in slides(list(range(6)), 6)] == [6]
    assert slides([], 6) == []
    t = [ET.localize(datetime(2026, 11, 24, h, m)) for h, m in ((10, 45), (13, 35), (16, 25))]
    assert clocks(t) == "10:45 AM, 1:35, 4:25 PM"


def test_caption_has_films_theaters_link_tags_and_credit():
    post = build_day(ROWS, DAY, CONFIG)
    text = build_caption(post, CONFIG)
    assert text.startswith("Today in DC · Tuesday, November 24")
    assert "Pick of the day: Touch of Evil (1958, dir. Orson Welles)" in text
    assert "7:15 PM · I Play Rocky (2026) @ Angelika Mosaic · 35mm" in text
    assert "damovies.org" in text and "Posters and synopses: TMDB" in text and "#dcmovies" in text
    assert "Wild Horse Nine" not in text and "The Garden" not in text
    assert len(text) <= LIMIT

    cfg = load_config()
    cfg["caption"]["max_films"] = 2
    assert "…and 3 more" in build_caption(post, cfg)


def test_list_rows_carry_a_poster_or_the_titles_initial():
    post = build_day(ROWS, DAY, CONFIG)
    network = next(e for e in post.entries if e.title == "Network")
    html = today_html(post.entries, DAY, CONFIG, thumbs={network.key: Path("/cache/w342/net.jpg")})
    assert html.count('<img class="thumb" src="file:///cache/w342/net.jpg"') == 1
    assert html.count('class="thumb blank display"') == 4          # the other four films: a letter, never another film's poster
    assert '<div class="thumb blank display">T</div>' in html      # Touch of Evil


def no_specials():
    """The highlight rule on its own: no film moved to the cover as a weekly special."""
    cfg = load_config()
    cfg["week"]["max_specials"] = 0
    cfg["weekend"]["max_specials"] = 0
    return cfg


def test_week_highlights_take_each_film_once_on_its_best_day():
    week = build_week(ROWS, DAY, no_specials())
    assert (week.start, week.end) == (DAY, DAY + timedelta(days=6))
    titles = [h.entry.title for h in week.highlights]
    assert sorted(titles) == sorted(set(titles))                    # no film twice
    assert titles == ["Blade II", "Network", "Late Autumn", "Touch of Evil", "I Play Rocky"]   # in date order
    by = {h.entry.title: h for h in week.highlights}
    assert by["Touch of Evil"].day == DAY and by["Touch of Evil"].more_days == 0 and by["Touch of Evil"].tag == "One day only"
    assert by["Network"].more_days == 1 and by["Network"].tag == "4K Restoration"
    assert by["Blade II"].more_days == 2 and week_where(by["Blade II"]) == "Regal · 3 theaters · 2 more days"
    assert "Wild Horse Nine" not in titles and "To Fly!" not in titles

    cfg = no_specials()
    cfg["week"]["max_films"] = 2
    assert [h.entry.title for h in build_week(ROWS, DAY, cfg).highlights] == ["Late Autumn", "Touch of Evil"]   # the two best scores
    assert build_week([], DAY, CONFIG).skipped


def test_week_image_and_caption():
    week = build_week(ROWS, DAY, no_specials())
    assert week_range(DAY, DAY + timedelta(days=6)) == "NOV 24 – 30"
    assert week_range(date(2026, 11, 28), date(2026, 12, 4)) == "NOV 28 – DEC 4"
    html = week_html(week.highlights, week.start, week.end, CONFIG, page=1, pages=1)
    assert "This week in <em>DC</em>" in html and "NOV 24 – 30" in html
    assert 'TUE NOV 24<span class="clock">3:30 PM</span>' in html and html.count('class="row"') == 5
    text = build_week_caption(week, CONFIG)
    assert text.startswith("This week in DC · November 24–30")
    assert "Tue 11/24, 3:30 PM · Touch of Evil (1958) @ Bethesda Row · One day only" in text
    assert "damovies.org" in text and "Posters and synopses: TMDB" in text and len(text) <= LIMIT


def test_weekend_is_friday_through_sunday():
    fri, sun = date(2026, 11, 27), date(2026, 11, 29)
    for d in (23, 24, 25, 26):                                        # Monday to Thursday: the coming weekend
        assert weekend_of(date(2026, 11, d)) == (fri, sun)
    assert weekend_of(fri) == (fri, sun)
    assert weekend_of(date(2026, 11, 28)) == (date(2026, 11, 28), sun)   # Saturday: Friday is over
    assert weekend_of(sun) == (sun, sun)
    assert week_range(sun, sun) == "NOV 29"


def test_weekend_highlights_only_hold_friday_to_sunday():
    rows = ROWS + [
        row("y1", "Yi Yi", at(3, 21), theater="suns-cinema", film_year=2000),                       # Friday
        row("k1", "Killer of Sheep", at(4, 19), film_year=1978, format="35mm"),                     # Saturday
        row("k2", "Killer of Sheep", at(5, 14), film_year=1978, format="35mm"),                     # Sunday
        row("m1", "Metropolis", at(6, 19), film_year=1927),                                         # Monday: after the weekend
    ]
    weekend = build_weekend(rows, DAY, CONFIG)                         # DAY is a Tuesday
    assert weekend.kind == "weekend" and weekend.label == "This weekend"
    assert (weekend.start, weekend.end) == (date(2026, 11, 27), date(2026, 11, 29))
    assert [(h.entry.title, h.day.day, h.more_days) for h in weekend.highlights] == [("Yi Yi", 27, 0), ("Killer of Sheep", 28, 1)]
    html = week_html(weekend.highlights, weekend.start, weekend.end, CONFIG, label=weekend.label)
    assert "This weekend in <em>DC</em>" in html and "NOV 27 – 29" in html and "FRI NOV 27" in html
    text = build_week_caption(weekend, CONFIG)
    assert text.startswith("This weekend in DC · November 27–29")
    assert "Sat 11/28, 7:00 PM · Killer of Sheep (1978) @ AFI Silver · 35mm" in text and "Metropolis" not in text
    assert build_weekend(ROWS, DAY, CONFIG).skipped                    # nothing listed that Friday to Sunday


def test_a_set_made_ahead_names_its_date_instead_of_today():
    post = build_day(ROWS, DAY, CONFIG)
    html = today_html(post.entries, DAY, CONFIG, ahead=True)
    assert "Now playing on <em>Nov 24</em>" in html and "Today in <em>" not in html
    assert "Today in <em>DC</em>" in today_html(post.entries, DAY, CONFIG)
    text = build_caption(post, CONFIG, ahead=True)
    assert text.startswith("Now playing on Tuesday, November 24") and "Playing Tuesday:" in text and "today" not in text.lower()
    assert "One day only" in text and pick_badges(post.pick, post.pick_stop, ahead=True) == ["One day only"]
    card = pick_html(post.pick, post.pick_stop, DAY, CONFIG, ahead=True)
    assert "One day only" in card and "Today only" not in card


def test_tiktok_format_is_9_16_with_the_same_content():
    post = build_day(ROWS, DAY, CONFIG)
    feed = pick_html(post.pick, post.pick_stop, DAY, CONFIG)
    tall = pick_html(post.pick, post.pick_stop, DAY, CONFIG, fmt="tall")
    assert "--h: 1350px" in feed and 'class="post pick feed"' in feed
    assert "--h: 1920px" in tall and 'class="post pick tall"' in tall
    assert "Touch of Evil" in tall and "3:30 PM" in tall
    assert 'class="post today tall"' in today_html(post.entries, DAY, CONFIG, fmt="tall")

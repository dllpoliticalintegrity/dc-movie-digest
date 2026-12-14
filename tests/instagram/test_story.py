from datetime import date, datetime, timedelta
from pathlib import Path
from scripts.instagram import story
from scripts.instagram.lineup import build_week, load_config
from scripts.newsletter.build import ET

CONFIG = load_config()
DAY = date(2026, 12, 14)   # a Monday


def at(offset, hour, minute=0):
    return ET.localize(datetime.combine(DAY + timedelta(days=offset), datetime.min.time())).replace(hour=hour, minute=minute).isoformat()


def row(id_, title, start, theater="afi-silver", **extra):
    base = {"id": id_, "title": title, "film_year": None, "director": None, "runtime_min": None, "format": None, "series": None,
            "description": None, "tmdb_poster": None, "tmdb_id": None, "cost_text": None, "start_at": start, "theater": theater,
            "url": None, "updated_at": "2026-12-14T09:10:00+00:00"}
    base.update(extra)
    return base


AFI = ("Silver Babies (infants welcome). 4K Restoration | $5 tickets for children 12 and under!. Intro and book event with Jeremy "
       "Arnold on Dec. 19 Guardian angel Clarence saves despondent George Bailey from suicide. He shows George what the town "
       "would be like had he never been born.")
ROWS = [
    row("w1", "It's A Wonderful Life", at(4, 18, 40), film_year=1946, director="Frank Capra", runtime_min=130, description=AFI,
        tmdb_poster="https://image.tmdb.org/t/p/w342/w.jpg"),
    row("w2", "It's A Wonderful Life", at(4, 11, 30), film_year=1946, director="Frank Capra", runtime_min=130, description=AFI),
    row("w3", "It's A Wonderful Life", at(5, 14), film_year=1946, description=AFI),
    row("c1", "A Christmas Story", at(5, 19), theater="packard-campus", film_year=1983, cost_text="Free",
        description="packard_theater. Ralphie Parker dreams of receiving a Red Ryder BB gun for Christmas."),
    row("d1", "Dune: Part Three", at(4, 20), film_year=2026, format="70mm",
        description="[DUNE: PARTE TRES] Honoree, AFI AWARDS 2026 | Directed by Denis Villeneuve, the saga concludes."),
]


def test_excerpt_keeps_the_film_and_drops_the_ticketing_notes():
    assert story.excerpt(AFI) == ("Guardian angel Clarence saves despondent George Bailey from suicide. "
                                  "He shows George what the town would be like had he never been born.")
    assert story.excerpt("[HISTOIRES PARALLÈLES] Farhadi reworks two Kieślowski films into a maze") == \
        "Farhadi reworks two Kieślowski films into a maze."
    assert story.excerpt("packard_theater. Ralphie dreams of a Red Ryder BB gun.") == "Ralphie dreams of a Red Ryder BB gun."
    assert story.excerpt("Life begins at 3am.") == "Life begins at 3am."
    assert story.excerpt(None) == "" and story.excerpt("$5 tickets | Q&A with the director") == ""
    long = "word " * 120
    cut = story.excerpt(long, limit=60)
    assert cut.endswith("…") and len(cut) <= 61


def test_cover():
    html = story.cover_html("This weekend", date(2026, 12, 18), date(2026, 12, 20), 12, CONFIG)
    assert '<span class="line">Weekend</span>' in html and '<span class="line">in DC</span>' in html
    assert '<div class="pill">Dec 18 – Dec 20</div>' in html and "@damovies202" in html and "12 films" in html
    assert "--h: 1350px" in html and "--h: 1920px" in story.cover_html("This week", DAY, DAY + timedelta(days=6), 1, CONFIG, fmt="tall")
    assert "1 film<" in story.cover_html("This week", DAY, DAY + timedelta(days=6), 1, CONFIG)


def test_film_slides_show_only_what_the_rows_hold():
    week = build_week(ROWS, DAY, CONFIG)
    by = {h.entry.title: h for h in week.highlights}
    life = by["It's A Wonderful Life"]
    html = story.film_html(life, 1, 3, CONFIG, Path("/cache/w.jpg"))
    assert ">It&#x27;s A Wonderful Life</h1>" in html and '<img src="file:///cache/w.jpg"' in html
    assert "Fri, Dec 18" in html and "AFI Silver" in html and "11:30 AM &amp; 6:40 PM" in html
    assert "1946 · Dir. Frank Capra · 130 min" in html and "Guardian angel Clarence" in html and "$5" not in html
    assert "<b>4K restoration.</b>" in html and "<b>Also playing 1 more day this week.</b>" in html
    assert "1/3" not in html and 'class="counter"' not in html     # the carousel shows its own counter

    xmas = story.film_html(by["A Christmas Story"], 2, 3, CONFIG)
    assert '<div class="sticker badge">' in xmas                       # no poster on record: a badge, never another film's poster
    assert "<b>Admission is free.</b>" in xmas and "packard_theater" not in xmas and "Dir." not in xmas
    dune = story.film_html(by["Dune: Part Three"], 3, 3, CONFIG)
    assert "<b>Shown on 70mm film.</b>" in dune and "Directed by Denis Villeneuve" in dune and "PARTE TRES" not in dune


def test_colours_in_turn_or_shuffled():
    pal = story.palette(CONFIG)
    off = load_config()
    off["story"]["shuffle"] = False
    assert story.slide_colors(off, 8) == [pal[1:][i % (len(pal) - 1)] for i in range(8)]

    on = load_config()
    on["story"]["shuffle"] = True
    a = story.slide_colors(on, 20, "week-2026-12-14")
    assert a == story.slide_colors(on, 20, "week-2026-12-14")            # the same week: the same order
    assert a != story.slide_colors(on, 20, "week-2026-12-21")            # the next week: another
    assert all(c in pal[1:] for c in a) and pal[0] not in a              # the cover's colour stays the cover's
    assert all(x != y for x, y in zip(a, a[1:]))                         # never the same colour twice in a row
    assert sorted(map(str, a[:6])) == sorted(map(str, pal[1:]))          # each round uses every colour once

    week = build_week(ROWS, DAY, on)
    first = story.film_html(week.highlights[0], 1, 3, on, seed="w")
    assert f"--bg: {story.slide_colors(on, 3, 'w')[0]['bg']}" in first
    assert f"--bg: {pal[0]['bg']}" in story.cover_html("This week", DAY, DAY, 1, on)


def test_every_slide_carries_the_flag_mark():
    from scripts.instagram.flag import flag_svg
    week = build_week(ROWS, DAY, CONFIG)
    for html in (story.cover_html("This week", DAY, DAY, 1, CONFIG), story.film_html(week.highlights[0], 1, 1, CONFIG)):
        assert '<div class="brand"><svg' in html and 'class="flag"' in html and "@damovies202</span>" in html
    mark = flag_svg()
    assert mark.count("<polygon") == 3                                   # three stars
    assert mark.count('fill="currentColor"/>') == 2                      # two strips where the bars are
    assert flag_svg(small=True).count('fill="#FFFFFF"/>') < mark.count('fill="#FFFFFF"/>')   # fewer holes when small


def test_cover_lists_the_weekly_specials():
    from scripts.instagram.lineup import Special
    specials = [Special("Dune: Part Three", 2026, "Lots of Theaters", 6), Special("Late Autumn", 1960, "Freer", 1, "Free")]
    html = story.cover_html("This week", DAY, DAY + timedelta(days=6), 12, CONFIG, specials=specials)
    assert 'class="slide cover with-specials feed"' in html and "Weekly specials" in html
    assert ">Dune: Part Three</div>" in html and "Lots of Theaters · 6 days" in html and "Freer · 1 day" in html
    assert '<span class="sp-tag">Free</span>' in html and "12 more films inside" in html
    assert "Weekly specials" not in story.cover_html("This week", DAY, DAY + timedelta(days=6), 12, CONFIG)


def test_specials_use_the_newsletter_rule_and_leave_the_film_slides():
    rows = [row(f"r{i}", "The Third Man", at(i, 19), film_year=1949, format="35mm") for i in range(6)]          # a long run
    rows += [row(f"m{i}", "Metropolis", at(2, 18), theater=t, film_year=1927) for i, t in
             enumerate(("afi-silver", "suns-cinema", "avalon"))]                                               # three theaters
    rows += [row("o1", "Late Autumn", at(3, 14), theater="freer", film_year=1960, cost_text="Free")]          # one-off
    week = build_week(rows, DAY, CONFIG)
    assert [(s.title, s.days, s.tag) for s in week.specials] == [("The Third Man", 6, "35mm"), ("Metropolis", 1, None)]
    assert week.specials[1].where == "Lots of Theaters"
    assert [h.entry.title for h in week.highlights] == ["Late Autumn"]       # specials are not repeated as film slides
    from scripts.instagram.caption import build_week_caption
    text = build_week_caption(week, CONFIG)
    assert "Weekly specials:\nThe Third Man (1949) @ AFI Silver · 6 days · 35mm\nMetropolis (1927) @ Lots of Theaters · 1 day" in text
    assert "Also playing:\nThu 12/17, 2:00 PM · Late Autumn (1960) @ Freer" in text

    cfg = load_config()
    cfg["week"]["max_specials"] = 0
    week = build_week(rows, DAY, cfg)
    assert week.specials == [] and "The Third Man" in [h.entry.title for h in week.highlights]


def test_a_special_is_tagged_only_when_every_showing_qualifies():
    rows = [row(f"d{i}", "Dune: Part Three", at(i, 20), film_year=2026, format="70mm" if i == 0 else "digital") for i in range(5)]
    rows += [row(f"c{i}", "A Christmas Story", at(i, 19), theater="packard-campus", film_year=1983, cost_text="Free") for i in range(4)]
    week = build_week(rows, DAY, CONFIG)
    tags = {s.title: s.tag for s in week.specials}
    assert tags == {"Dune: Part Three": None, "A Christmas Story": "Free"}


def test_daily_cover_lists_the_best_of_the_day_with_the_pick():
    from scripts.instagram.lineup import build_day
    rows = [row("a", "Matinee Thing", at(0, 10), theater="amc-georgetown", film_year=2001),
            row("b", "Touch of Evil", at(0, 19), theater="bethesda-row", film_year=1958),
            row("c", "The Third Man", at(0, 13), film_year=1949, format="35mm")]
    post = build_day(rows, DAY, CONFIG)
    entries = sorted(post.entries, key=lambda e: e.first)
    html = story.day_cover_html(DAY, entries, CONFIG, pick=post.pick)
    assert "Movies " in html and "Today" in html and "<div class=\"pill\">Monday, Dec 14</div>" in html
    assert "Playing today" in html and html.count('class="lineup-row"') == len(entries)
    assert f">{post.pick.title}<span class=\"sp-pick\">" in html and "1:00 PM" in html
    ahead = story.day_cover_html(DAY, entries, CONFIG, ahead=True, pick=post.pick)
    assert "Now Playing" in ahead and "Dec 14" in ahead and "Playing Monday" in ahead and "Today" not in ahead
    assert "<div class=\"pill\">Monday</div>" in ahead                     # the headline already has the date

    cfg = load_config()
    cfg["story"]["cover_rows"] = 2
    small = story.day_cover_html(DAY, entries, cfg, pick=post.pick)
    assert small.count('class="lineup-row"') == 1 and "+2 more inside" in small and f">{post.pick.title}<" in small


def test_pick_slide_is_labelled():
    week = build_week(ROWS, DAY, CONFIG)
    html = story.film_html(week.highlights[0], 1, 1, CONFIG, kicker="Pick of the day")
    assert 'class="top has-kicker"' in html and "Pick of the day</div>" in html
    assert 'class="top has-kicker"' not in story.film_html(week.highlights[0], 1, 1, CONFIG)


def test_headlines_and_the_mark_share_the_dc_red():
    week = build_week(ROWS, DAY, CONFIG)
    red = story.dc_red(CONFIG)
    for html in (story.cover_html("This week", DAY, DAY, 1, CONFIG),
                 story.day_cover_html(DAY, [h.entry for h in week.highlights], CONFIG),
                 story.film_html(week.highlights[0], 1, 1, CONFIG)):
        assert f"--dc-red: {red};" in html and f'color="{red}"' in html          # the headline's colour and the mark's
    assert "color: var(--dc-red); -webkit-text-stroke" in story.cover_html("This week", DAY, DAY, 1, CONFIG)
    cfg = load_config()
    cfg["story"]["dc_red"] = "#E91436"
    assert "--dc-red: #E91436;" in story.cover_html("This week", DAY, DAY, 1, cfg)


def test_title_patterns():
    from scripts.instagram.lineup import title_matches
    assert title_matches("It's A Wonderful Life", ["its a wonderful life"])
    assert title_matches("It's A Wonderful Life", ["*wonderful*"]) and not title_matches("It's A Wonderful Life", ["wonderful"])
    assert title_matches("$5 Secret Movie 12/14/26", ["*secret movie*"]) and title_matches("Carol", ["Carol"])
    assert not title_matches("A Christmas Carol", ["Carol"])                    # a whole title unless * says otherwise
    assert title_matches("Dune: Part Three", ["dune*"]) and title_matches("Hundreds of Beavers", ["*beavers"])
    assert not title_matches("Dune", []) and not title_matches("Dune", ["*"])


SELECT_ROWS = [
    row("t1", "Touch of Evil", at(1, 19), theater="bethesda-row", film_year=1958),
    row("t2", "The Third Man", at(2, 19), film_year=1949, format="35mm"),
    row("t3", "Gilda", at(3, 19), film_year=1946),
    *[row(f"w{i}", "Wild Horse Nine", at(i, 20), theater="avalon", film_year=2026) for i in range(7)],   # a new release: not listed by the rule
    *[row(f"r{i}", "Blade II", at(i, 12), theater=t, film_year=2002, series="Repertory")
      for i in range(2) for t in ("regal-laurel", "regal-majestic", "regal-kingstowne")],             # a weekly special (three theaters)
    row("s1", "$5 Secret Movie 12/15/26", at(1, 19), theater="atlantic-plumbing"),
]


def test_include_and_exclude_choose_the_slides():
    cfg = load_config()
    cfg["week"]["max_films"] = 2
    week = build_week(SELECT_ROWS, DAY, cfg)
    assert [h.entry.title for h in week.highlights] == ["Touch of Evil", "The Third Man"] and [s.title for s in week.specials] == ["Blade II"]
    assert [h.entry.title for h in week.runners_up] == ["Gilda"]                # qualified, did not fit
    assert "$5 Secret Movie" not in str([h.entry.title for h in week.highlights + week.runners_up])   # config: never featured

    week = build_week(SELECT_ROWS, DAY, cfg, include=["Wild Horse Nine", "*blade*", "Casablanca"], exclude=["Touch of Evil"])
    titles = [h.entry.title for h in week.highlights]
    assert "Wild Horse Nine" in titles and "Blade II" in titles                 # chosen by hand: in, ahead of the rule
    assert "Touch of Evil" not in titles + [h.entry.title for h in week.runners_up]
    assert [s.title for s in week.specials] == ["Blade II"]                     # an included special stays on the cover too
    assert any("Casablanca" in n for n in week.notes)
    assert len(week.highlights) == 2                                            # the included films take the places

    assert build_week(SELECT_ROWS, DAY, cfg, exclude=["Blade II"]).specials == []   # excluded: off the cover as well


def test_span_overrides_file(tmp_path):
    from scripts.instagram.lineup import load_span_overrides
    f = tmp_path / "overrides.yaml"
    f.write_text('week:\n  "2026-12-14":\n    include: ["Network"]\n    exclude: ["Krampus"]\nweekend: {}\n')
    assert load_span_overrides("week", DAY, f) == {"include": ["Network"], "exclude": ["Krampus"]}
    assert load_span_overrides("weekend", DAY, f) == {"include": [], "exclude": []}
    assert load_span_overrides("week", DAY, tmp_path / "missing.yaml") == {"include": [], "exclude": []}

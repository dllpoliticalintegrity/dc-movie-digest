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


def test_slides_take_turns_through_the_palette():
    week = build_week(ROWS, DAY, CONFIG)
    pal = story.palette(CONFIG)
    first, second = (story.film_html(h, i, 3, CONFIG) for i, h in enumerate(week.highlights[:2], start=1))
    assert f"--bg: {pal[1]['bg']}" in first and f"--bg: {pal[2]['bg']}" in second
    assert f"--bg: {pal[0]['bg']}" in story.cover_html("This week", DAY, DAY, 1, CONFIG)

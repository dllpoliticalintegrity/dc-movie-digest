"""Make today's Instagram images and caption from the site's showtimes.

    python -m scripts.instagram.generate                       # today (Eastern) → out/instagram/<date>/
    python -m scripts.instagram.generate --date 2026-11-27
    python -m scripts.instagram.generate --pick "The Third Man" --pick-theater afi-silver
    python -m scripts.instagram.generate --no-posters          # the typographic layout
    python -m scripts.instagram.generate --save-rows rows.json # keep the rows; replay with --rows rows.json

Writes 01-pick.jpg, 02-today.jpg … (a carousel of at most ten; 4:5 for
Instagram, and 9:16 copies for TikTok in tiktok/), caption.txt
and post.json; --week and --weekend add week-01.jpg … and weekend-01.jpg …
with their own captions. Nothing is written when the day has no showtimes or the data
was not refreshed today: the run logs why and exits cleanly.
"""
from __future__ import annotations
import argparse
import json
import logging
import os
import shutil
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any
from scripts.instagram import data, posters, render, story, synopsis
from scripts.instagram.caption import build_caption, build_week_caption
from scripts.instagram.lineup import (DayPost, Highlight, build_day, build_week, build_weekend, load_config, load_overrides,
                                      load_span_overrides, weekend_of)
from scripts.newsletter.build import ET

log = logging.getLogger(__name__)
TIKTOK_DIR = "tiktok"   # inside the day's folder: the 9:16 versions, under the same names


def skip(reason: str) -> int:
    log.warning("instagram: no post generated: %s", reason)
    print(f"::warning::instagram: no post generated: {reason}", flush=True)
    return 0


def manifest(post: DayPost, images: list[Path], caption: str) -> dict[str, Any]:
    pick, stop = post.pick, post.pick_stop
    return {
        "date": post.day.isoformat(),
        "images": [p.name for p in images],
        "caption": caption,
        "pick": None if not pick or not stop else {
            "title": pick.title, "year": pick.year, "director": pick.director, "theater": stop.slug,
            "times": [t.isoformat() for t in stop.times], "reason": post.pick_reason,
            "screening_ids": [r.get("id") for r in stop.rows],
        },
        "films": [{"title": e.title, "year": e.year, "theaters": [s.slug for s in e.stops],
                   "first": e.first.isoformat(), "tag": e.tag, "score": e.score} for e in post.entries],
    }


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--date", type=date.fromisoformat, help="day to post about (default: today, Eastern time)")
    p.add_argument("--days-ahead", type=int, default=0, help="post about the day this many days after --date (1 = tomorrow); its list is headed 'Now playing on <date>'")
    p.add_argument("--week", action="store_true", help="also make the This Week in DC images (week-01.jpg …) for the week from that day")
    p.add_argument("--weekend", action="store_true", help="also make the This Weekend in DC images (weekend-01.jpg …) for Friday through Sunday")
    p.add_argument("--no-tiktok", action="store_true", help="skip the 9:16 TikTok versions (tiktok/01-pick.jpg …)")
    p.add_argument("--out", type=Path, default=Path("out/instagram"), help="output folder; a folder per date is made inside it")
    p.add_argument("--pick", help="title to feature as Pick of the Day (must be in the day's lineup)")
    p.add_argument("--pick-theater", help="theater slug for --pick, when the film plays at several")
    p.add_argument("--include", action="append", default=[], metavar="TITLES",
                   help="week/weekend: films that get a slide whatever the rule says (titles separated by ';'; *word* matches part of a title)")
    p.add_argument("--exclude", action="append", default=[], metavar="TITLES",
                   help="week/weekend: films that get no slide and are left off the cover (titles separated by ';')")
    p.add_argument("--no-posters", action="store_true", help="skip TMDB and use the typographic layout")
    p.add_argument("--poster-cache", type=Path, default=posters.DEFAULT_CACHE)
    p.add_argument("--synopsis-cache", type=Path, default=synopsis.DEFAULT_CACHE)
    p.add_argument("--config", type=Path, help="another config.yaml")
    p.add_argument("--rows", type=Path, help="read screenings from a JSON file instead of Supabase")
    p.add_argument("--save-rows", type=Path, help="also write the fetched screenings to this JSON file")
    p.add_argument("--allow-stale", action="store_true", help="generate even if today's data was not refreshed recently")
    p.add_argument("--html-only", action="store_true", help="write the HTML and caption but render no images")
    a = p.parse_args(argv)

    data.load_dotenv()
    config = load_config(a.config)
    today = datetime.now(ET).date()
    day = (a.date or today) + timedelta(days=a.days_ahead)
    # how far past the day the extra sets reach, so their last day still has its two weeks of lookahead
    reach = max(int((config.get("week") or {}).get("days") or 7) - 1 if a.week else 0,
                (weekend_of(day)[1] - day).days if a.weekend else 0)
    window = (config.get("pick") or {}).get("one_night_window") or {}
    first = day - timedelta(days=int(window.get("days_before", 7)))
    last = day + timedelta(days=int(window.get("days_after", 14)) + reach)

    rows = data.read_rows(a.rows) if a.rows else data.fetch_rows(first, last)
    if a.save_rows:
        a.save_rows.parent.mkdir(parents=True, exist_ok=True)
        a.save_rows.write_text(json.dumps(rows))
    log.info("instagram: %d screenings from %s through %s", len(rows), first, last)

    if day >= today and not a.rows and not a.allow_stale:
        stale = data.stale_reason(rows, day, float(config.get("max_data_age_hours") or 20))
        if stale:
            return skip(stale + " (--allow-stale generates anyway)")

    override = {"title": a.pick, "theater": a.pick_theater} if a.pick else load_overrides().get(day.isoformat())
    post = build_day(rows, day, config, override)
    for note in post.notes:
        log.warning("instagram: %s", note)
    if post.skipped or not post.pick or not post.pick_stop:
        return skip(post.skipped or "no film to feature")
    log.info("instagram: pick %r at %s (%s)", post.pick.title, post.pick_stop.name, post.pick_reason)

    ahead = a.days_ahead > 0   # made before its day: the list says "Now playing on <date>", not "Today in DC"
    out_dir = a.out / day.isoformat()
    if out_dir.exists():
        shutil.rmtree(out_dir)   # a second run for the same day replaces the first
    out_dir.mkdir(parents=True)

    poster = None if a.no_posters else posters.poster_file(post.pick, a.poster_cache)
    spans = []
    split = lambda values: [t.strip() for v in values for t in v.split(";") if t.strip()]   # noqa: E731
    for wanted, build, kind in ((a.weekend, build_weekend, "weekend"), (a.week, build_week, "week")):
        if wanted:
            first_day = weekend_of(day)[0] if kind == "weekend" else day
            chosen = load_span_overrides(kind, first_day)          # overrides.yaml, for this carousel's first day
            span = build(rows, day, config, include=chosen["include"] + split(a.include), exclude=chosen["exclude"] + split(a.exclude))
            for note in span.notes:
                log.warning("instagram: %s", note)
            if span.runners_up:
                log.info("instagram: %s runners-up (score): %s", kind,
                         "; ".join(f"{h.entry.title} ({h.entry.score})" for h in span.runners_up[:12]))
            if span.skipped:
                log.warning("instagram: no %s images: %s", span.kind, span.skipped)
            else:
                spans.append(span)
    lineup_cfg = config.get("lineup") or {}
    day_story = (lineup_cfg.get("style") or "story") == "story"
    # The day's carousel in the story style: the pick first, then the rest of the lineup in time order,
    # as many as a carousel holds after its cover.
    day_films = []
    if day_story:
        room = int(lineup_cfg.get("max_films") or 19)
        keep = sorted(post.entries, key=lambda e: (e is not post.pick, -e.score, e.first, e.title))[:room]
        day_films = [post.pick] + sorted((e for e in keep if e is not post.pick), key=lambda e: (e.first, e.title))
        if len(post.entries) > room:
            log.info("instagram: %d films today; the carousel keeps the %d with the highest score", len(post.entries), room)
    # small list posters: the day's lineup and any weekly carousel in the "list" style
    listed = ([] if day_story else post.entries) + [h.entry for span in spans if (config.get(span.kind) or {}).get("style") == "list"
                                                    for h in span.highlights]
    thumbs = {} if a.no_posters else posters.thumbnails(listed, a.poster_cache)

    lineup_slides = render.slides(post.entries, int((config.get("lineup") or {}).get("per_slide") or 6))
    span_slides = [render.slides(span.highlights, int((config.get(span.kind) or {}).get("per_slide") or 6)) for span in spans]
    story_style = {span.kind: ((config.get(span.kind) or {}).get("style") or "story") == "story" for span in spans}
    # the story style puts each film's poster on its own slide, at the larger size
    span_posters = {} if a.no_posters else {h.entry.key: posters.poster_file(h.entry, a.poster_cache)
                                            for span in spans if story_style[span.kind] for h in span.highlights}
    if not a.no_posters:
        span_posters.update({e.key: posters.poster_file(e, a.poster_cache) for e in day_films if e.key not in span_posters})
    # TMDB synopses for every film that gets a slide (none without TMDB_API_KEY: the theaters' text is used)
    slide_films = day_films + [h.entry for span in spans if story_style[span.kind] for h in span.highlights]
    texts = synopsis.synopses(slide_films, a.synopsis_cache)
    if slide_films:
        log.info("instagram: TMDB synopses for %d of %d slides%s", len(texts), len({e.key for e in slide_films}),
                 "" if os.environ.get("TMDB_API_KEY") else " (TMDB_API_KEY not set: the theaters' descriptions are used)")

    def batches_for(fmt: str) -> list[list[tuple[str, str]]]:
        """The pages of each set, as (name, html): the day's post first, then each span."""
        if day_story:
            n = len(day_films)
            seed = f"day-{day.isoformat()}"
            day_pages = [("01-cover", story.day_cover_html(day, sorted(day_films, key=lambda e: (e.first, e.title)), config, fmt=fmt,
                                                           ahead=ahead, pick=post.pick))]
            day_pages += [(f"{i + 1:02d}-film", story.film_html(Highlight(entry=e, day=day), i, n, config, span_posters.get(e.key), fmt=fmt,
                                                                seed=seed, kicker="Pick of the day" if e is post.pick else None,
                                                                synopsis=texts.get(e.key)))
                          for i, e in enumerate(day_films, start=1)]
        else:
            day_pages = [("01-pick", render.pick_html(post.pick, post.pick_stop, day, config, poster, ahead=ahead, fmt=fmt))]
            for i, group in enumerate(lineup_slides, start=1):
                day_pages.append((f"{i + 1:02d}-today", render.today_html(group, day, config, page=i, pages=len(lineup_slides),
                                                                          thumbs=thumbs, ahead=ahead, fmt=fmt)))
        out = [day_pages]
        for span, groups in zip(spans, span_slides):
            if story_style[span.kind]:
                n = len(span.highlights)
                pages = [(f"{span.kind}-01", story.cover_html(span.label, span.start, span.end, n, config, fmt=fmt, specials=span.specials))]
                seed = f"{span.kind}-{span.start.isoformat()}"   # the shuffled colours: the same for the same week
                pages += [(f"{span.kind}-{i + 1:02d}", story.film_html(h, i, n, config, span_posters.get(h.entry.key), fmt=fmt, seed=seed,
                                                                       synopsis=texts.get(h.entry.key)))
                          for i, h in enumerate(span.highlights, start=1)]
                out.append(pages)
            else:
                out.append([(f"{span.kind}-{i:02d}", render.week_html(group, span.start, span.end, config, page=i, pages=len(groups),
                                                                      thumbs=thumbs, label=span.label, fmt=fmt))
                            for i, group in enumerate(groups, start=1)])
        return out

    # Instagram's 4:5 images go in the day's folder, TikTok's 9:16 ones in its tiktok/ folder, under the same names.
    formats = [("feed", out_dir)] + ([] if a.no_tiktok else [("tall", out_dir / TIKTOK_DIR)])
    image_names: dict[str, list[list[str]]] = {}
    for fmt, folder in formats:
        folder.mkdir(parents=True, exist_ok=True)
        batches = []
        for named in batches_for(fmt):
            files = []
            for name, html in named:
                f = folder / f"{name}.html"
                f.write_text(html)
                files.append(f)
            batches.append(files)
        rendered = [] if a.html_only else render.to_jpegs([f for batch in batches for f in batch], fmt=fmt)
        taken = iter(rendered)
        image_names[fmt] = [[str(next(taken).relative_to(out_dir)) for _ in batch] if rendered else [] for batch in batches]

    caption = build_caption(post, config, ahead=ahead)
    (out_dir / "caption.txt").write_text(caption + "\n")
    images = [out_dir / n for n in image_names["feed"][0]]
    record = manifest(post, images, caption)
    if "tall" in image_names:
        record["tiktok"] = image_names["tall"][0]
    for n, span in enumerate(spans, start=1):
        span_caption = build_week_caption(span, config)
        (out_dir / f"{span.kind}-caption.txt").write_text(span_caption + "\n")
        record[span.kind] = {
            "start": span.start.isoformat(), "end": span.end.isoformat(),
            "images": image_names["feed"][n], "caption": span_caption,
            "films": [{"title": h.entry.title, "year": h.entry.year, "day": h.day.isoformat(), "first": h.entry.first.isoformat(),
                       "theaters": [s.slug for s in h.entry.stops], "tag": h.tag, "score": h.entry.score, "more_days": h.more_days}
                      for h in span.highlights],
            # films that qualified but did not fit, best first: the ones to name in include
            "runners_up": [{"title": h.entry.title, "year": h.entry.year, "day": h.day.isoformat(), "score": h.entry.score,
                            "theaters": [s.slug for s in h.entry.stops]} for h in span.runners_up],
        }
        if "tall" in image_names:
            record[span.kind]["tiktok"] = image_names["tall"][n]
    (out_dir / "post.json").write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n")
    log.info("instagram: %d films, %d image(s)%s, poster %s, %d of %d list posters → %s", len(post.entries), len(images),
             "".join(f", {len(names)} {span.kind} image(s)" for span, names in zip(spans, image_names["feed"][1:])),
             "yes" if poster else "no", len(thumbs), len({e.key for e in listed}), out_dir)
    print(f"::notice::instagram: {len(images)} image(s) for {day.isoformat()}, pick: {post.pick.title} at {post.pick_stop.name}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

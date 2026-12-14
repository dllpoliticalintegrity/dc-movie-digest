"""The Instagram caption: the pick, the film list with theaters, the link, hashtags and the poster credit."""
from __future__ import annotations
from datetime import date
from typing import Any
from scripts.instagram.lineup import DayPost, Entry, WeekPost, clock
from scripts.instagram.render import pick_badges

LIMIT = 2200   # Instagram's caption limit, in characters


def _times(times: list[Any]) -> str:
    return ", ".join(clock(t) for t in times)


def _film_line(e: Entry) -> str:
    title = f"{e.title} ({e.year})" if e.year else e.title
    line = f"{clock(e.first)} · {title} @ {e.where}"
    return f"{line} · {e.tag}" if e.tag else line


def build_caption(post: DayPost, config: dict[str, Any], ahead: bool = False) -> str:
    """`ahead` is for a set made before its day: it names the date instead of saying "today"."""
    cfg = config.get("caption") or {}
    link = cfg.get("link", "damovies.org")
    day: date = post.day
    long_day = f"{day.strftime('%A')}, {day.strftime('%B')} {day.day}"
    head = f"Now playing on {long_day}" if ahead else f"Today in DC · {long_day}"
    out: list[str] = [head, ""]

    if post.pick and post.pick_stop:
        p, stop = post.pick, post.pick_stop
        credits = ", ".join(x for x in (str(p.year) if p.year else "", f"dir. {p.director}" if p.director else "") if x)
        out.append(f"Pick of the day: {p.title}" + (f" ({credits})" if credits else ""))
        detail = f"{stop.name}, {_times(stop.times)}"
        notes = pick_badges(p, stop, ahead)
        out.append(detail + (" · " + " · ".join(notes) if notes else ""))
        out.append("")

    tail = ["", f"Every showtime and ticket link: {link}", "", cfg.get("credit", "Posters: TMDB")]
    tags = " ".join(cfg.get("hashtags") or [])
    if tags:
        tail += ["", tags]

    films = post.entries[: int(cfg.get("max_films") or 12)]
    while True:
        lines = [_film_line(e) for e in films]
        rest = len(post.entries) - len(films)
        if rest:
            lines.append(f"…and {rest} more")
        text = "\n".join(out + [f"Playing {day.strftime('%A')}:" if ahead else "Playing today:"] + lines + tail)
        if len(text) <= LIMIT or not films:
            return text
        films = films[:-1]


def build_week_caption(week: WeekPost, config: dict[str, Any]) -> str:
    cfg = config.get("caption") or {}
    a, b = week.start, week.end
    if a == b:
        span = f"{a.strftime('%B')} {a.day}"
    else:
        span = f"{a.strftime('%B')} {a.day}–{b.day}" if a.month == b.month else f"{a.strftime('%B')} {a.day} – {b.strftime('%B')} {b.day}"
    head = [f"{week.label} in DC · {span}", ""]
    if week.specials:
        head.append("Weekly specials:")
        for sp in week.specials:
            title = f"{sp.title} ({sp.year})" if sp.year else sp.title
            head.append(f"{title} @ {sp.where} · {sp.run}" + (f" · {sp.tag}" if sp.tag else ""))
        head.append("")
        if week.highlights:
            head.append("Also playing:")
    tail = ["", f"Every showtime and ticket link: {cfg.get('link', 'damovies.org')}", "", cfg.get("credit", "Posters: TMDB")]
    tags = " ".join(cfg.get("hashtags") or [])
    if tags:
        tail += ["", tags]
    items = list(week.highlights)
    while True:
        lines = []
        for h in items:
            e = h.entry
            title = f"{e.title} ({e.year})" if e.year else e.title
            line = f"{h.day.strftime('%a')} {h.day.month}/{h.day.day}, {clock(e.first)} · {title} @ {e.where}"
            lines.append(f"{line} · {h.tag}" if h.tag else line)
        rest = len(week.highlights) - len(items)
        if rest:
            lines.append(f"…and {rest} more")
        text = "\n".join(head + lines + tail)
        if len(text) <= LIMIT or not items:
            return text
        items = items[:-1]

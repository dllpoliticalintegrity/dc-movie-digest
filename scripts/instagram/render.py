"""Fill the HTML templates and photograph them: 1080x1350 for Instagram ("feed"), 1080x1920 for TikTok ("tall").

`pick_html` and `today_html` are pure (rows in, HTML out); `to_jpegs` drives
Chromium through Playwright. Fonts and posters are local files, so rendering
never waits on the network.
"""
from __future__ import annotations
import html as html_mod
import os
from datetime import date, datetime
from pathlib import Path
from typing import Any
from scripts.instagram.lineup import Entry, Highlight, Stop, clock, stop_tags

HERE = Path(__file__).resolve().parent
TEMPLATES = HERE / "templates"
FONTS = HERE / "fonts"
WIDTH, HEIGHT = 1080, 1350
FORMATS = {"feed": (1080, 1350), "tall": (1080, 1920)}   # Instagram 4:5, TikTok 9:16
MAX_ALSO = 3   # later showtimes named on a lineup row before "+N more"


def esc(s: Any) -> str:
    return html_mod.escape(str(s), quote=True)


def header_date(day: date) -> str:
    """TUE · NOV 24"""
    return f"{day.strftime('%a').upper()} · {day.strftime('%b').upper()} {day.day}"


def _fill(template: str, values: dict[str, str]) -> str:
    for key, value in values.items():
        template = template.replace("{{" + key + "}}", value)
    return template


def week_range(start: date, end: date) -> str:
    """NOV 24 – 30, or NOV 28 – DEC 4"""
    a = f"{start.strftime('%b').upper()} {start.day}"
    if start == end:
        return a
    return f"{a} – {end.day}" if start.month == end.month else f"{a} – {end.strftime('%b').upper()} {end.day}"


def _page(kind: str, title: str, body: str, day: date | str, config: dict[str, Any], fmt: str = "feed") -> str:
    colors = config.get("colors") or {}
    return _fill((TEMPLATES / "base.html").read_text(), {
        "TITLE": esc(title),
        "FONTS": FONTS.as_uri(),
        "BACKGROUND": esc(colors.get("background", "#121110")),
        "TEXT": esc(colors.get("text", "#F4EFE6")),
        "MUTED": esc(colors.get("muted", "#A39B8F")),
        "RULE": esc(colors.get("rule", "#3A3631")),
        "ACCENT": esc(colors.get("accent", "#F2B33D")),
        "CSS": (TEMPLATES / "post.css").read_text(),
        "KIND": kind,
        "FORMAT": fmt,
        "WIDTH": str(FORMATS[fmt][0]),
        "HEIGHT": str(FORMATS[fmt][1]),
        "DATE": esc(day if isinstance(day, str) else header_date(day)),
        "LINK": esc((config.get("caption") or {}).get("link", "damovies.org")),
        "BODY": body,
    })


def pick_badges(entry: Entry, stop: Stop, ahead: bool = False) -> list[str]:
    """What sets the featured screening apart, e.g. ["35mm print", "One night only"]."""
    out = [f"{t} print" if t in ("35mm", "70mm", "16mm", "IMAX 70mm") else t for t in stop_tags([stop])]
    if "one_night_only" in entry.film_flags:
        out.append("One day only" if ahead else "Today only")
    return out


def pick_meta(entry: Entry) -> str:
    """1995 · Dir. Kevin Reynolds, with whichever parts the data has."""
    parts = [str(entry.year)] if entry.year else []
    if entry.director:
        parts.append(f"Dir. {entry.director}")
    return " · ".join(parts)


def pick_html(entry: Entry, stop: Stop, day: date, config: dict[str, Any], poster: Path | None = None, ahead: bool = False,
              fmt: str = "feed") -> str:
    badges = "".join(f'<span class="badge">{esc(b)}</span>' for b in pick_badges(entry, stop, ahead))
    chips = "".join(f'<span class="chip">{esc(clock(t))}</span>' for t in stop.times)
    place = stop.neighborhood
    body = _fill((TEMPLATES / "pick.html").read_text(), {
        "LAYOUT": "" if poster else "plain",
        "POSTER": f'      <img class="poster" src="{esc(poster.resolve().as_uri())}" alt="">' if poster else "",
        "BADGES": badges,
        "TITLE_MIN": "40" if poster else "72",
        "FILM": esc(entry.title),
        "META": esc(pick_meta(entry)),
        "THEATER": esc(stop.name),
        "NEIGHBORHOOD": f'        <div class="neighborhood">{esc(place)}</div>' if place else "",
        "CHIPS": chips,
    })
    return _page("pick", f"Pick of the Day: {entry.title}", body, day, config, fmt)


def clocks(times: list[datetime]) -> str:
    """"1:35, 4:25, 7:15 PM": AM/PM is said once per run of times that share it."""
    out = []
    for i, t in enumerate(times):
        last_of_run = i == len(times) - 1 or times[i + 1].strftime("%p") != t.strftime("%p")
        out.append(clock(t) if last_of_run else clock(t).rsplit(" ", 1)[0])
    return ", ".join(out)


def row_where(entry: Entry) -> str:
    """Theater line of a lineup row; a single theater also names its later showtimes."""
    if len(entry.stops) > 1:
        return entry.where
    later = entry.stops[0].times[1:]
    if not later:
        return entry.where
    more = f" +{len(later) - MAX_ALSO} more" if len(later) > MAX_ALSO else ""
    return f"{entry.where} · also {clocks(later[:MAX_ALSO])}{more}"


def _thumb(entry: Entry, thumbs: dict[str, Path] | None) -> str:
    f = (thumbs or {}).get(entry.key)
    if f:
        return f'<img class="thumb" src="{esc(f.resolve().as_uri())}" alt="">'
    # no poster on record: the title's first letter in the poster's place
    initial = next((c for c in entry.title if c.isalnum()), "")
    return f'<div class="thumb blank display">{esc(initial)}</div>'


def _row(when: str, entry: Entry, where: str, tag: str | None, thumbs: dict[str, Path] | None) -> str:
    badge = f'<div class="tag">{esc(tag)}</div>' if tag else ""
    return ('    <div class="row">\n'
            f'      <div class="time">{when}</div>\n'
            f'      {_thumb(entry, thumbs)}\n'
            f'      <div><div class="film-line"><div class="film display" data-fit data-wrap data-min="32">{esc(entry.title)}</div>{badge}</div>'
            f'<div class="where">{esc(where)}</div></div>\n'
            '    </div>')


def _list_page(kind: str, headline: str, title: str, rows: list[str], day: date | str, config: dict[str, Any], page: int, pages: int,
               fmt: str = "feed") -> str:
    body = _fill((TEMPLATES / "today.html").read_text(), {
        "HEADLINE": headline,
        "PAGER": f"{page} / {pages}" if pages > 1 else "",
        "ROWS": "\n".join(rows),
    })
    return _page(kind, title, body, day, config, fmt)


def short_date(day: date) -> str:
    """Nov 25"""
    return f"{day.strftime('%b')} {day.day}"


def today_html(entries: list[Entry], day: date, config: dict[str, Any], page: int = 1, pages: int = 1,
               thumbs: dict[str, Path] | None = None, ahead: bool = False, fmt: str = "feed") -> str:
    """The day's lineup. `ahead` is for a set made before its day: it names the date instead of saying "today"."""
    rows = [_row(esc(clock(e.first)), e, row_where(e), e.tag, thumbs) for e in entries]
    if ahead:
        return _list_page("today", f"Now playing on <em>{esc(short_date(day))}</em>", f"Now playing on {short_date(day)}",
                          rows, day, config, page, pages, fmt)
    return _list_page("today", "Today in <em>DC</em>", f"Today in DC, {header_date(day)}", rows, day, config, page, pages, fmt)


def week_where(h: Highlight) -> str:
    """Theater line of a highlight: where, and how many other days this week it plays."""
    if not h.more_days:
        return h.entry.where
    return f"{h.entry.where} · {h.more_days} more day{'s' if h.more_days > 1 else ''}"


def week_html(highlights: list[Highlight], start: date, end: date, config: dict[str, Any], page: int = 1, pages: int = 1,
              thumbs: dict[str, Path] | None = None, label: str = "This week", fmt: str = "feed") -> str:
    rows = []
    for h in highlights:
        when = f'{esc(header_date(h.day).replace(" · ", " "))}<span class="clock">{esc(clock(h.entry.first))}</span>'
        rows.append(_row(when, h.entry, week_where(h), h.tag, thumbs))
    return _list_page("week", f"{esc(label)} in <em>DC</em>", f"{label} in DC, {week_range(start, end)}", rows,
                      week_range(start, end), config, page, pages, fmt)


def slides(entries: list, per_slide: int) -> list[list]:
    """Split the lineup over as few slides as it needs, evenly (14 films → 5, 5, 4)."""
    if not entries:
        return []
    count = -(-len(entries) // per_slide)
    base, extra = divmod(len(entries), count)
    out, i = [], 0
    for n in range(count):
        size = base + (1 if n < extra else 0)
        out.append(entries[i:i + size])
        i += size
    return out


def to_jpegs(html_files: list[Path], quality: int = 92, fmt: str = "feed") -> list[Path]:
    """Render each HTML file to a JPEG beside it, at the format's size. Needs `pip install playwright` and a Chromium."""
    width, height = FORMATS[fmt]
    from playwright.sync_api import sync_playwright   # imported here so the pure half needs no browser
    out: list[Path] = []
    with sync_playwright() as p:
        # INSTAGRAM_CHROMIUM points at a Chromium already on the machine, instead of Playwright's own download.
        browser = p.chromium.launch(executable_path=os.environ.get("INSTAGRAM_CHROMIUM") or None)
        page = browser.new_page(viewport={"width": width, "height": height}, device_scale_factor=1)
        for f in html_files:
            page.goto(f.resolve().as_uri())
            page.wait_for_function("document.documentElement.dataset.ready === '1'")
            page.wait_for_function("Array.from(document.images).every(i => i.complete && i.naturalWidth > 0)")
            target = f.with_suffix(".jpg")
            page.screenshot(path=str(target), type="jpeg", quality=quality, clip={"x": 0, "y": 0, "width": width, "height": height})
            out.append(target)
        browser.close()
    return out

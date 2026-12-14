"""The weekly carousels in "story" style: a cover, then one film per slide.

    cover:  "Movies This Week in DC" (or This Weekend) in a heavy rounded face,
            a date pill, the account handle and the site.
    film:   title in a serif, the poster as a tilted sticker, a white band with
            day | theater | time, then the facts in bold and a short excerpt of
            the theater's own description, and a line pointing to the site.

Every word comes from the screenings rows, theaters.yaml or config.yaml; the
excerpt is the theater's text with ticketing notes left out, never rewritten.
"""
from __future__ import annotations
import html as html_mod
import random
import re
from datetime import date
from pathlib import Path
from typing import Any
from scripts.instagram.flag import flag_svg
from scripts.instagram.lineup import Entry, Highlight, Special, Stop, clock
from scripts.instagram.render import FONTS, FORMATS, TEMPLATES, _fill, esc

# Parts of a theater's description that are about tickets and events rather than the film.
_NOTE_RE = re.compile(
    r"\$\d|tickets?\b|\bintro(duction)?\b|book (event|signing)|Q&A|\bmembers?\b|infants|honoree|nominee|"
    r"(opening|closing) night|special (presentation|engagement)|guest|screening:|advance screening|insider|"
    r"anniversary|restor|in 70mm|in 35mm|\bRSVP|register|sold out|\bpresented by\b|director'?s cut|"
    r"open caption|closed caption|subtitled|oscar|academy award|selection, |standby|line will form|toast|\bminutes before\b",
    re.I,
)
_SPLIT_RE = re.compile(r"\s*\|\s*|(?<=[.!?])\s+(?=[A-Z“\"'(\[])")
# A note that runs into the synopsis with no full stop: "…on Dec. 19 and Dec. 21 In this suspenseful noir…"
_AFTER_DATE_RE = re.compile(r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.? \d{1,2}\s+(?=[A-Z][a-z])")
DEFAULT_PALETTE = [
    {"bg": "#3E4D40", "ink": "#F6F1E4"},   # muted green (the cover)
    {"bg": "#DCD6AE", "ink": "#1E1C16"},   # khaki
    {"bg": "#22442B", "ink": "#F6F1E4"},   # forest
    {"bg": "#E8C9B4", "ink": "#1E1C16"},   # blush
    {"bg": "#5B1F24", "ink": "#F6F1E4"},   # burgundy
    {"bg": "#C9D5DD", "ink": "#1E1C16"},   # pale blue
    {"bg": "#26304A", "ink": "#F6F1E4"},   # navy
]
ICONS = {
    "day": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
    "where": '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5a7 7 0 0 0-7 7c0 5.2 7 12 7 12s7-6.8 7-12a7 7 0 0 0-7-7zm0 9.6a2.6 2.6 0 1 1 0-5.2 2.6 2.6 0 0 1 0 5.2z"/></svg>',
    "time": '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4.5l3 2M8 3.5 5 6M16 3.5 19 6"/></svg>',
}
STAR = '<svg class="star" viewBox="0 0 100 100"><path d="M50 4 61 36 95 38 68 59 78 93 50 73 22 93 32 59 5 38 39 36Z"/></svg>'
SQUIGGLE = ('<svg class="squiggle" viewBox="0 0 104 30" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">'
            '<path d="M3 17c8-12 14 10 22-1s14 11 22 0 14 11 22 0 12 9 26 1"/><path d="M86 8l10 9-12 5" /></svg>')


def palette(config: dict[str, Any]) -> list[dict[str, str]]:
    return ((config.get("story") or {}).get("palette")) or DEFAULT_PALETTE


def slide_colors(config: dict[str, Any], count: int, seed: str = "") -> list[dict[str, str]]:
    """Colours for `count` film slides, from the palette after the cover's.

    In turn by default. With story.shuffle, in a mixed order that depends on
    `seed` (the carousel's kind and first day), so the same week always comes
    out the same and the next week differently; neighbouring slides never share
    a colour.
    """
    pal = palette(config)
    pool = pal[1:] or pal
    if not (config.get("story") or {}).get("shuffle") or len(pool) < 2:
        return [pool[i % len(pool)] for i in range(count)]
    rng = random.Random(seed)
    out: list[dict[str, str]] = []
    while len(out) < count:
        round_ = pool[:]
        rng.shuffle(round_)
        if out and round_[0] == out[-1]:          # no repeat where one round meets the next
            round_[0], round_[-1] = round_[-1], round_[0]
        out.extend(round_)
    return out[:count]


def dc_red(config: dict[str, Any]) -> str:
    """The red of the DC flag: the flag mark and every cover headline."""
    st = config.get("story") or {}
    return st.get("dc_red") or st.get("flag_red") or "#D2102A"


def brand(config: dict[str, Any]) -> str:
    """The flag mark and the handle, top left of every slide."""
    red = dc_red(config)
    return f'<div class="brand">{flag_svg(small=True, red=red, css_class="flag")}<span class="handle">{esc(handle(config))}</span></div>'


def excerpt(text: str | None, limit: int = 300, notes: bool = True) -> str:
    """The theater's description without its ticketing notes, cut at a sentence or word near `limit`.

    notes=False is for text that has none (a TMDB synopsis): only cut, nothing left out.
    """
    if not text:
        return ""
    text = re.sub(r"\s+", " ", html_mod.unescape(text)).strip()
    text = re.sub(r"^(\[[^\]]*\]\s*)+", "", text)      # [ORIGINAL TITLE] [ROMANIZED TITLE] before the synopsis
    parts = []
    for p in (p.strip() for p in _SPLIT_RE.split(text) if p and p.strip()):
        if notes and _NOTE_RE.search(p):
            # keep what follows the note's last date, if anything does
            tail = _AFTER_DATE_RE.split(p)[-1].strip() if _AFTER_DATE_RE.search(p) else ""
            if tail and not _NOTE_RE.search(tail):
                parts.append(tail)
            continue
        parts.append(p)
    parts = [re.sub(r"^(\[[^\]]*\]\s*)+", "", p) for p in parts]   # [ORIGINAL TITLE] at the head of any part
    kept = [p for p in parts if len(p.split()) >= 3 and not re.fullmatch(r"[\w.-]+", p)]
    out = ""
    for p in kept:
        if not p.endswith((".", "!", "?", "”", '"', "…")):
            p += "."
        if len(out) + len(p) + 1 > limit:
            if not out:   # one long sentence: cut it at a word
                cut = p[:limit].rsplit(" ", 1)[0].rstrip(",;:—-")
                out = cut + "…"
            break
        out = f"{out} {p}".strip()
    return out


def _times(stop: Stop) -> str:
    t = stop.times
    if len(t) == 1:
        return clock(t[0])
    if len(t) == 2:
        a, b = clock(t[0]), clock(t[1])
        return f"{a.rsplit(' ', 1)[0]} & {b}" if a[-2:] == b[-2:] else f"{a} & {b}"
    return f"{clock(t[0])} +{len(t) - 1} more"


def _facts(h: Highlight) -> list[str]:
    e, stop = h.entry, h.entry.best_stop
    out = []
    if stop.gauge:
        out.append(f"Shown on {stop.gauge} film." if stop.gauge != "IMAX 70mm" else "Shown in IMAX 70mm.")
    if stop.restoration:
        out.append(f"{stop.restoration}.".replace("Restoration.", "restoration."))
    if all(s.free for s in e.stops):
        out.append("Admission is free.")
    if "one_night_only" in e.film_flags:
        out.append("One day only.")
    elif h.more_days:
        out.append(f"Also playing {h.more_days} more day{'s' if h.more_days > 1 else ''} this week.")
    if len(e.stops) > 1:
        out.append(f"Also at {len(e.stops) - 1} more theater{'s' if len(e.stops) > 2 else ''} that day.")
    return out


def _page(kind: str, title: str, body: str, config: dict[str, Any], fmt: str, colors: dict[str, str]) -> str:
    c = config.get("colors") or {}
    return _fill((TEMPLATES / "story.html").read_text(), {
        "TITLE": esc(title), "FONTS": FONTS.as_uri(),
        "WIDTH": str(FORMATS[fmt][0]), "HEIGHT": str(FORMATS[fmt][1]),
        "BG": esc(colors["bg"]), "INK": esc(colors["ink"]),
        "ACCENT": esc((config.get("story") or {}).get("accent") or "#E8742B"),
        "DCRED": esc(dc_red(config)),
        "BAND": esc((config.get("story") or {}).get("band") or "#C1121F"),
        "CREAM": esc((config.get("story") or {}).get("cream") or "#F1F2D2"),
        "CSS": (TEMPLATES / "story.css").read_text(),
        "KIND": kind, "FORMAT": fmt, "BODY": body,
    })


def handle(config: dict[str, Any]) -> str:
    return (config.get("story") or {}).get("handle") or "@damovies202"


def span_dates(start: date, end: date) -> str:
    """Dec 14 – Dec 20"""
    a, b = f"{start.strftime('%b')} {start.day}", f"{end.strftime('%b')} {end.day}"
    return a if start == end else f"{a} – {b}"


def cover_html(label: str, start: date, end: date, films: int, config: dict[str, Any], fmt: str = "feed",
               specials: list[Special] | None = None) -> str:
    """label: "This week" or "This weekend". With specials, the cover lists them under a smaller headline."""
    when = label.split()[-1].capitalize()        # Week / Weekend
    link = esc((config.get("caption") or {}).get("link", "damovies.org"))
    count = f'<div class="count">{films} more film{"s" if films != 1 else ""} inside</div>' if specials and films else (
        f'<div class="count">{films} film{"s" if films != 1 else ""}</div>' if films else "")
    if specials:
        rows = "".join(
            f'<li><div class="sp-title" data-fit data-min="26">{esc(sp.title)}</div>'
            f'<div class="sp-meta">{esc(sp.where)} · {esc(sp.run)}' + (f' <span class="sp-tag">{esc(sp.tag)}</span>' if sp.tag else "") +
            '</div></li>' for sp in specials)
        body = (f'{brand(config)}{count}'
                f'<h1 class="headline compact"><span class="line">Movies {STAR}This{STAR}</span>'
                f'<span class="line">{esc(when)} in DC</span></h1>'
                f'<div class="pill">{esc(span_dates(start, end))}</div>'
                f'<section class="specials" data-fit-box><div class="kicker">Weekly specials</div><ol>{rows}</ol></section>'
                f'<div class="follow-line">every showtime at {link}</div>')
        kind = "cover with-specials"
    else:
        body = (f'{brand(config)}{count}'
                f'<h1 class="headline"><span class="line">Movies</span><span class="line">{STAR}This{STAR}</span>'
                f'<span class="line">{esc(when)}</span><span class="line">in DC</span></h1>'
                f'<div class="pill">{esc(span_dates(start, end))}</div>'
                f'<div class="follow-line">Repertory · art house · museum · {link}</div>')
        kind = "cover"
    return _page(kind, f"Movies {label.lower()} in DC", body, config, fmt, palette(config)[0])


def film_html(h: Highlight, index: int, total: int, config: dict[str, Any], poster: Path | None = None, fmt: str = "feed",
              seed: str = "", kicker: str | None = None, synopsis: str | None = None) -> str:
    """Slide `index` (1-based, after the cover) of `total` film slides; `seed` picks the shuffled colour order."""
    e, stop = h.entry, h.entry.best_stop
    colors = slide_colors(config, total, seed)[index - 1]
    if poster:
        sticker = f'<div class="sticker"><img src="{esc(poster.resolve().as_uri())}" alt=""></div>'
    else:
        sticker = f'<div class="sticker badge">{esc(h.tag or "Repertory")}</div>'
    where = stop.name     # the theater the times are for; the others are counted in the facts
    meta = " · ".join(x for x in (str(e.year) if e.year else "", f"Dir. {e.director}" if e.director else "",
                                  f"{e.rows[0]['runtime_min']} min" if e.rows and e.rows[0].get("runtime_min") else "") if x)
    limits = (config.get("story") or {}).get("excerpt_chars") or {}
    limit = int(limits.get(fmt) or (460 if fmt == "tall" else 300))
    # TMDB's synopsis when there is one (story.synopsis: tmdb); else the theater's own text, its ticketing notes left out
    use_tmdb = ((config.get("story") or {}).get("synopsis") or "tmdb") == "tmdb"
    words = excerpt(synopsis, limit, notes=False) if (synopsis and use_tmdb) else \
        excerpt(next((r.get("description") for r in e.rows if r.get("description")), None), limit)
    facts = _facts(h)
    body_parts = []
    if meta:
        body_parts.append(f'<p class="meta">{esc(meta)}</p>')
    if words:
        body_parts.append(f"<p>{esc(words)}</p>")
    if facts:
        body_parts.append('<p class="facts">' + "".join(f"<b>{esc(f)}</b>" for f in facts) + "</p>")
    day = f"{h.day.strftime('%a')}, {h.day.strftime('%b')} {h.day.day}"
    # no slide counter: Instagram and TikTok show their own on a carousel
    label = f'<div class="kicker-line">{STAR}{esc(kicker)}</div>' if kicker else ""
    body = (f'<div class="top{" has-kicker" if kicker else ""}">{brand(config)}{label}'
            f'<div class="title-box" data-fit-box><h1 class="title" data-fit data-min="44">{esc(e.title)}</h1></div>{sticker}</div>'
            f'<div class="band"><div>{ICONS["day"]}<span>{esc(day)}</span></div>'
            f'<div>{ICONS["where"]}<span data-fit data-min="22">{esc(where)}</span></div>'
            f'<div>{ICONS["time"]}<span>{esc(_times(stop))}</span></div></div>'
            f'<div class="body">{"".join(body_parts)}</div>'
            f'<div class="foot"><div class="follow">every showtime at {esc((config.get("caption") or {}).get("link", "damovies.org"))}</div>{SQUIGGLE}</div>')
    return _page("film", e.title, body, config, fmt, colors)


def day_cover_html(day: date, entries: list[Entry], config: dict[str, Any], fmt: str = "feed", ahead: bool = False,
                   pick: Entry | None = None) -> str:
    """The daily carousel's cover: the headline, the date, and the day's lineup with times.

    `ahead` is for a set made the day before: "Now Playing on Dec 15" rather than "Today".
    """
    rows_max = int((config.get("story") or {}).get("cover_rows") or 8)
    link = esc((config.get("caption") or {}).get("link", "damovies.org"))
    short = f"{day.strftime('%b')} {day.day}"
    if ahead:
        headline = (f'<span class="line">Now Playing</span><span class="line">on {STAR}{esc(short)}{STAR}</span>')
        kicker = f"Playing {day.strftime('%A')}"
    else:
        headline = f'<span class="line">Movies {STAR}Today{STAR}</span><span class="line">in DC</span>'
        kicker = "Playing today"
    # the best of the day (the pick always), shown in time order
    room = rows_max if len(entries) <= rows_max else rows_max - 1
    best = sorted(entries, key=lambda e: (e is not pick, -e.score, e.first, e.title))[:room]
    shown = sorted(best, key=lambda e: (e.first, e.title))
    rows = []
    for e in shown:
        star = f'<span class="sp-pick">{STAR}Pick</span>' if pick is not None and e is pick else ""
        rows.append(f'<li class="lineup-row"><div class="sp-time">{esc(clock(e.first))}</div>'
                    f'<div class="sp-main"><div class="sp-title" data-fit data-min="24">{esc(e.title)}{star}</div>'
                    f'<div class="sp-meta">{esc(e.best_stop.name if len(e.stops) == 1 else e.where)}'
                    + (f' <span class="sp-tag">{esc(e.tag)}</span>' if e.tag else "") + '</div></div></li>')
    if len(entries) > len(shown):
        rows.append(f'<li class="lineup-more">+{len(entries) - len(shown)} more inside →</li>')
    count = f'<div class="count">{len(entries)} film{"s" if len(entries) != 1 else ""} inside</div>'
    body = (f'{brand(config)}{count}'
            f'<h1 class="headline compact">{headline}</h1>'
            f'<div class="pill">{esc(day.strftime("%A")) if ahead else esc(day.strftime("%A")) + ", " + esc(short)}</div>'
            f'<section class="specials lineup" data-fit-box><div class="kicker">{esc(kicker)}</div><ol>{"".join(rows)}</ol></section>'
            f'<div class="follow-line">every showtime at {link}</div>')
    return _page("cover with-specials day", f"Movies in DC, {short}", body, config, fmt, palette(config)[0])

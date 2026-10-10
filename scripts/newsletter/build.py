"""Turn a week of screenings into the newsletter issue (pure functions, no I/O).

The issue mirrors what the site treats as worth a trip: film prints first, then
older films, then series and special events. Multiplexes (AMC, Regal) appear
only through their special screenings, as on the site's default view.

    issue = build_issue(rows, week_start=date(2026, 10, 15))
    markdown = render_markdown(issue)      # what goes to Buttondown (Markdown is its native format)
    html = render_html(issue)              # a preview for the run's artifacts
"""
from __future__ import annotations
import html as html_mod
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any, Iterable
import pytz
from scripts.shared.theaters import load_theaters

ET = pytz.timezone("America/New_York")
FILM_GAUGES = {"35mm", "70mm", "16mm", "imax70"}
FORMAT_LABELS = {"35mm": "35mm", "70mm": "70mm", "16mm": "16mm", "imax70": "IMAX 70mm", "imax": "IMAX"}
PICKS = 8
PICKS_PER_SERIES = 2
DAYS = 7
# Labels theaters or our scrapers use as catch-alls, not programmes worth a section.
GENERIC_SERIES = {"new releases", "special engagements", "repertory", "re-release", "fathom events"}
_NORM_RE = re.compile(r"[^a-z0-9]+")


@dataclass
class Film:
    title: str
    year: int | None
    director: str | None
    runtime_min: int | None
    showtimes: list[dict[str, Any]] = field(default_factory=list)

    @property
    def key(self) -> str:
        return f"{_NORM_RE.sub('', self.title.lower())}|{self.year or ''}"

    @property
    def poster(self) -> str | None:
        for s in self.showtimes:
            if s.get("tmdb_poster"):
                return s["tmdb_poster"]
        for s in self.showtimes:
            if s.get("poster_url"):
                return s["poster_url"]
        return None

    @property
    def formats(self) -> list[str]:
        seen: list[str] = []
        for s in self.showtimes:
            f = s.get("format")
            if f in FORMAT_LABELS and f not in seen:
                seen.append(f)
        return seen

    @property
    def series(self) -> str | None:
        return next((s["series"] for s in self.showtimes if s.get("series")), None)

    @property
    def programme(self) -> str | None:
        """The series, unless it is a catch-all label."""
        return self.series if self.series and self.series.lower() not in GENERIC_SERIES else None

    @property
    def description(self) -> str | None:
        return next((s["description"] for s in self.showtimes if s.get("description")), None)

    @property
    def theaters(self) -> list[str]:
        seen: list[str] = []
        for s in self.showtimes:
            if s["theater"] not in seen:
                seen.append(s["theater"])
        return seen

    def score(self, year_now: int) -> int:
        """The site's ranking (print +4, older film +2, series +1) plus +1 off the multiplex circuit."""
        theaters = load_theaters()
        score = 0
        if any(s.get("format") in FILM_GAUGES for s in self.showtimes):
            score += 4
        if self.year is not None and self.year <= year_now - 2:
            score += 2
        if self.programme:
            score += 1
        if any(not (theaters.get(t) or {}).get("multiplex") for t in self.theaters):
            score += 1
        return score


@dataclass
class Issue:
    week_start: date
    week_end: date
    films: list[Film]
    picks: list[Film]
    on_film: list[Film]
    by_series: dict[str, list[Film]]
    by_day: dict[date, list[Film]]
    theater_count: int
    showtime_count: int

    @property
    def title(self) -> str:
        return f"This week at the movies: {_range(self.week_start, self.week_end)}"

    @property
    def subtitle(self) -> str:
        n = len(self.films)
        return f"{n} film{'s' if n != 1 else ''} on {self.theater_count} screens around DC, {self.showtime_count} showtimes"


def local_dt(iso: str) -> datetime:
    return datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(ET)


def is_special(row: dict[str, Any], year_now: int) -> bool:
    """A multiplex screening worth listing: a series, a film print, or an older film."""
    return bool(row.get("series")) or row.get("format") in FILM_GAUGES or (
        row.get("film_year") is not None and row["film_year"] <= year_now - 2)


def group_films(rows: Iterable[dict[str, Any]]) -> list[Film]:
    """Group rows by film, folding year-less listings into the dated one (as the site does)."""
    films: dict[str, Film] = {}
    for r in rows:
        f = Film(title=r["title"], year=r.get("film_year"), director=r.get("director"), runtime_min=r.get("runtime_min"))
        film = films.setdefault(f.key, f)
        film.director = film.director or r.get("director")
        film.runtime_min = film.runtime_min or r.get("runtime_min")
        film.showtimes.append(r)
    by_title: dict[str, list[Film]] = defaultdict(list)
    for f in films.values():
        by_title[f.key.split("|")[0]].append(f)
    for group in by_title.values():
        dated = [f for f in group if f.year is not None]
        if not dated:
            continue
        target = max(dated, key=lambda f: len(f.showtimes))
        for f in group:
            if f.year is None:
                target.showtimes.extend(f.showtimes)
                films.pop(f.key, None)
    out = list(films.values())
    for f in out:
        f.showtimes.sort(key=lambda s: s["start_at"])
    out.sort(key=lambda f: (f.showtimes[0]["start_at"], f.title))
    return out


def build_issue(rows: Iterable[dict[str, Any]], week_start: date, days: int = DAYS) -> Issue:
    theaters = load_theaters()
    week_end = week_start + timedelta(days=days - 1)
    year_now = week_start.year
    kept = []
    for r in rows:
        day = local_dt(r["start_at"]).date()
        if not (week_start <= day <= week_end):
            continue
        t = theaters.get(r["theater"])
        if t is None or not t.get("enabled", True):
            continue
        if t.get("multiplex") and not is_special(r, year_now):
            continue
        kept.append(r)
    films = group_films(kept)

    ranked = sorted(enumerate(films), key=lambda p: (-p[1].score(year_now), p[0]))
    picks: list[Film] = []
    per_series: dict[str, int] = defaultdict(int)
    for _, f in ranked:
        if len(picks) == PICKS:
            break
        if f.programme and per_series[f.programme] >= PICKS_PER_SERIES:
            continue
        picks.append(f)
        if f.programme:
            per_series[f.programme] += 1
    on_film = [f for f in films if any(s.get("format") in FILM_GAUGES for s in f.showtimes)]

    by_series: dict[str, list[Film]] = defaultdict(list)
    for f in films:
        if f.programme:
            by_series[f.programme].append(f)
    by_series = dict(sorted(by_series.items(), key=lambda kv: (-len(kv[1]), kv[0])))

    by_day: dict[date, list[Film]] = defaultdict(list)
    for f in films:
        for d in sorted({local_dt(s["start_at"]).date() for s in f.showtimes}):
            by_day[d].append(f)
    by_day = {d: by_day[d] for d in sorted(by_day)}

    return Issue(
        week_start=week_start, week_end=week_end, films=films, picks=picks, on_film=on_film,
        by_series=by_series, by_day=by_day,
        theater_count=len({s["theater"] for f in films for s in f.showtimes}),
        showtime_count=sum(len(f.showtimes) for f in films),
    )


# ---- rendering -------------------------------------------------------------

def _range(a: date, b: date) -> str:
    if a.month == b.month:
        return f"{a.strftime('%B')} {a.day}–{b.day}"
    return f"{a.strftime('%B')} {a.day} – {b.strftime('%B')} {b.day}"


def fmt_time(iso: str) -> str:
    d = local_dt(iso)
    h = d.hour % 12 or 12
    ampm = "am" if d.hour < 12 else "pm"
    return f"{h}{ampm}" if d.minute == 0 else f"{h}:{d.minute:02d}{ampm}"


def theater_name(slug: str, short: bool = True) -> str:
    t = load_theaters().get(slug) or {}
    return t.get("short_name" if short else "name") or slug


def film_title(f: Film) -> str:
    return f"{f.title} ({f.year})" if f.year else f.title


def site_url(path: str, site: str) -> str:
    return site.rstrip("/") + path


MAX_TIMES = 4


def _theater_times(dts: list[datetime], one_day: bool) -> str:
    """Up to four times listed; a longer run is summarised ("daily 11:15am", "Fri–Wed, 16 showtimes")."""
    if one_day:
        times = [fmt_time(d.isoformat()) for d in dts]
        return ", ".join(times) if len(times) <= MAX_TIMES else f"{', '.join(times[:MAX_TIMES])} +{len(times) - MAX_TIMES} more"
    days = sorted({d.date() for d in dts})
    clock = {fmt_time(d.isoformat()) for d in dts}
    if len(dts) <= MAX_TIMES:
        return ", ".join(f"{d.strftime('%a')} {fmt_time(d.isoformat())}" for d in dts)
    span = days[0].strftime("%a") if len(days) == 1 else f"{days[0].strftime('%a')}–{days[-1].strftime('%a')}"
    if len(clock) == 1 and len(days) == len(dts):
        return f"{'daily' if len(days) >= 6 else span} {clock.pop()}"
    return f"{span}, {len(dts)} showtimes"


def showtimes_line(f: Film, day: date | None = None) -> str:
    """'Thu 7pm, Sat 2pm at AFI Silver · Fri–Wed, 12 showtimes at Suns Cinema' (one day: times only)."""
    by_theater: dict[str, list[datetime]] = defaultdict(list)
    for s in f.showtimes:
        d = local_dt(s["start_at"])
        if day is not None and d.date() != day:
            continue
        by_theater[s["theater"]].append(d)
    parts = [f"{_theater_times(dts, day is not None)} at {theater_name(t)}" for t, dts in by_theater.items()]
    if len(parts) > 3:
        parts = parts[:3] + [f"and {len(by_theater) - 3} more theaters"]
    return " · ".join(parts)


def render_markdown(issue: Issue, site: str = "https://damovies.org") -> str:
    week = issue.week_start.isoformat()
    out: list[str] = []
    out.append(f"*{issue.subtitle}.* Every showtime, with filters by theater and format, is on "
               f"[the calendar]({site_url('/week/' + week, site)}); the "
               f"[poster wall]({site_url('/posters/' + week, site)}) shows the week at a glance.")
    out.append("")

    if issue.picks:
        out.append("## Picks of the week")
        out.append("")
        for f in issue.picks:
            link = site_url(f"/screening/{f.showtimes[0]['id']}", site)
            if f.poster:
                out.append(f"[![{film_title(f)}]({f.poster})]({link})")
                out.append("")
            facts = [x for x in (f"dir. {f.director}" if f.director else None,
                                 f"{f.runtime_min} min" if f.runtime_min else None,
                                 ", ".join(FORMAT_LABELS[x] for x in f.formats if x in FILM_GAUGES or x == "imax") or None,
                                 f.series if f.programme or (f.series or "").lower() == "re-release" else None) if x]
            out.append(f"**[{film_title(f)}]({link})**" + (f" — {' · '.join(facts)}" if facts else ""))
            out.append("")
            out.append(showtimes_line(f))
            out.append("")
            if f.description:
                out.append(_clip(f.description, 280))
                out.append("")

    if issue.on_film:
        out.append("## On film")
        out.append("")
        for f in issue.on_film:
            gauges = ", ".join(FORMAT_LABELS[x] for x in f.formats if x in FILM_GAUGES)
            out.append(f"- **{film_title(f)}** ({gauges}) — {showtimes_line(f)}")
        out.append("")

    if issue.by_series:
        out.append("## Series and special events")
        out.append("")
        for name, films in issue.by_series.items():
            out.append(f"**{name}**")
            out.append("")
            for f in films:
                out.append(f"- {film_title(f)} — {showtimes_line(f)}")
            out.append("")

    out.append("## Day by day")
    out.append("")
    for d, films in issue.by_day.items():
        out.append(f"**{d.strftime('%A, %B')} {d.day}**")
        out.append("")
        for f in films:
            out.append(f"- {film_title(f)} — {showtimes_line(f, d)}")
        out.append("")

    out.append("---")
    out.append("")
    out.append(f"Showtimes come straight from each theater's own listings and can change; confirm with the box office. "
               f"Browse everything, including every AMC and Regal showtime, at [{site.replace('https://', '')}]({site}). "
               f"Posters and film details may come from TMDB; this newsletter uses the TMDB API but is not endorsed or certified by TMDB.")
    return "\n".join(out).rstrip() + "\n"


def render_html(issue: Issue, site: str = "https://damovies.org") -> str:
    """A plain preview of the issue for the workflow's artifacts and the `--out` file."""
    md = render_markdown(issue, site)
    body = []
    for block in md.split("\n\n"):
        block = block.strip()
        if not block:
            continue
        if block.startswith("## "):
            body.append(f"<h2>{_inline(block[3:])}</h2>")
        elif block == "---":
            body.append("<hr>")
        elif all(line.startswith("- ") for line in block.splitlines()):
            body.append("<ul>" + "".join(f"<li>{_inline(l[2:])}</li>" for l in block.splitlines()) + "</ul>")
        else:
            body.append(f"<p>{_inline(block)}</p>")
    return ("<!doctype html><meta charset=utf-8><title>" + html_mod.escape(issue.title) + "</title>"
            "<style>body{max-width:40em;margin:2em auto;font:16px/1.5 Georgia,serif;color:#222}img{max-width:220px;display:block}</style>"
            f"<h1>{html_mod.escape(issue.title)}</h1>" + "\n".join(body))


def _inline(md: str) -> str:
    s = html_mod.escape(md, quote=False)
    s = re.sub(r"\[!\[([^\]]*)\]\(([^)]+)\)\]\(([^)]+)\)", r'<a href="\3"><img alt="\1" src="\2"></a>', s)
    s = re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", r'<img alt="\1" src="\2">', s)
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<em>\1</em>", s)
    return s.replace("\n", "<br>")


def _clip(text: str, n: int) -> str:
    text = " ".join(text.replace("Watch the Trailer", " ").split())
    if len(text) <= n:
        return text
    cut = text[:n].rsplit(" ", 1)[0]
    return cut.rstrip(".,;:") + "…"

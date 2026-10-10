"""Turn the coming days' screenings into the newsletter issue (pure functions, no I/O).

The format follows the original DC Movie Digest on Substack: short. One line
per film, "Title @ Theater", linked to the theater's own page, in three
sections:

    # Weekly Specials          films running several days or at several theaters
    # This Weekend:            Friday / Saturday / Sunday, one list per day
    # Next Week:               Monday … Sunday, one list per day

No showtimes, posters or blurbs: those are on the site. Only repertory
screenings make the daily lists (older films, film prints, series and special
events, free shows); multiplexes appear only through their special screenings.

    issue = build_issue(rows, start=date(2026, 10, 16))   # a Friday, 10 days
    markdown = render_markdown(issue)                      # what goes to Buttondown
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
GAUGE_LABELS = {"35mm": "35mm", "70mm": "70mm", "16mm": "16mm", "imax70": "IMAX 70mm"}
DAYS = 10                 # Friday through the Sunday after next
PER_DAY = 6               # longest daily list
SPECIAL_DAYS = 4          # a run this long is a Weekly Special rather than a daily entry
SPECIAL_THEATERS = 3      # …as is a film playing at this many theaters
MAX_SPECIALS = 6          # the rest of the candidates go back into the daily lists
MIN_RUNTIME = 60          # shorter films (the museum IMAX documentaries) are left out
LOTS = 3                  # "Lots of Theaters" from this many distinct names
# Labels theaters or our scrapers use as catch-alls, not programmes.
GENERIC_SERIES = {"new releases", "special engagements", "repertory", "re-release", "fathom events"}
_NORM_RE = re.compile(r"[^a-z0-9]+")


@dataclass
class Film:
    title: str
    year: int | None
    showtimes: list[dict[str, Any]] = field(default_factory=list)

    @property
    def key(self) -> str:
        return f"{_NORM_RE.sub('', self.title.lower())}|{self.year or ''}"

    @property
    def days(self) -> list[date]:
        return sorted({local_dt(s["start_at"]).date() for s in self.showtimes})

    @property
    def theaters(self) -> list[str]:
        seen: list[str] = []
        for s in self.showtimes:
            if s["theater"] not in seen:
                seen.append(s["theater"])
        return seen

    @property
    def series(self) -> str | None:
        return next((s["series"] for s in self.showtimes if s.get("series")), None)

    @property
    def programme(self) -> str | None:
        """The series, unless it is a catch-all label."""
        return self.series if self.series and self.series.lower() not in GENERIC_SERIES else None

    @property
    def gauge(self) -> str | None:
        return next((GAUGE_LABELS[s["format"]] for s in self.showtimes if s.get("format") in FILM_GAUGES), None)

    @property
    def free(self) -> bool:
        return any((s.get("cost_text") or "").strip().lower() == "free" for s in self.showtimes)

    @property
    def url(self) -> str | None:
        return next((s["url"] for s in self.showtimes if s.get("url")), None)

    @property
    def runtime_min(self) -> int | None:
        return next((s["runtime_min"] for s in self.showtimes if s.get("runtime_min")), None)

    def score(self, year_now: int) -> int:
        """Film print +4, older film +2, series +1, repertory house +1, free +1."""
        theaters = load_theaters()
        score = 0
        if self.gauge:
            score += 4
        if self.year is not None and self.year <= year_now - 2:
            score += 2
        if self.programme:
            score += 1
        if any(not (theaters.get(t) or {}).get("multiplex") for t in self.theaters):
            score += 1
        if self.free:
            score += 1
        return score


@dataclass
class Issue:
    start: date
    end: date
    films: list[Film]
    specials: list[Film]
    weekend: dict[date, list[Film]]
    next_week: dict[date, list[Film]]
    showtime_count: int

    @property
    def title(self) -> str:
        return f"Movies in DC: {_range(self.start, self.end)}"

    @property
    def subtitle(self) -> str:
        names = [f.title for f in self.specials]
        for films in list(self.weekend.values()) + list(self.next_week.values()):
            names.extend(f.title for f in films)
        top: list[str] = []
        for n in names:
            if n not in top:
                top.append(n)
            if len(top) == 3:
                break
        return f"{', '.join(top)}, and much more..." if top else "The week's screenings around DC."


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
        f = Film(title=r["title"], year=r.get("film_year"))
        films.setdefault(f.key, f).showtimes.append(r)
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


def build_issue(rows: Iterable[dict[str, Any]], start: date, days: int = DAYS) -> Issue:
    theaters = load_theaters()
    end = start + timedelta(days=days - 1)
    year_now = start.year
    kept = []
    for r in rows:
        day = local_dt(r["start_at"]).date()
        if not (start <= day <= end):
            continue
        t = theaters.get(r["theater"])
        if t is None or not t.get("enabled", True):
            continue
        if t.get("multiplex") and not is_special(r, year_now):
            continue
        kept.append(r)
    films = group_films(kept)

    # repertory only: an older film, a print, a programme, or a free show; no shorts
    listed = [f for f in films if f.score(year_now) >= 2 and not (f.runtime_min and f.runtime_min < MIN_RUNTIME)]
    candidates = [f for f in listed if len(f.days) >= SPECIAL_DAYS or len(f.theaters) >= SPECIAL_THEATERS]
    candidates.sort(key=lambda f: (-f.score(year_now), -len(f.days), f.title))
    specials = candidates[:MAX_SPECIALS]
    daily = [f for f in listed if f not in specials]

    by_day: dict[date, list[Film]] = defaultdict(list)
    for f in daily:
        for d in f.days:
            by_day[d].append(f)
    for d, fs in by_day.items():
        fs.sort(key=lambda f: (-f.score(year_now), next(s["start_at"] for s in f.showtimes if local_dt(s["start_at"]).date() == d)))
        del fs[PER_DAY:]

    first_monday = next((start + timedelta(days=i) for i in range(7) if (start + timedelta(days=i)).weekday() == 0), None)
    weekend = {d: by_day[d] for d in sorted(by_day) if first_monday is None or d < first_monday}
    next_week = {d: by_day[d] for d in sorted(by_day) if first_monday is not None and d >= first_monday}

    return Issue(start=start, end=end, films=films, specials=specials, weekend=weekend, next_week=next_week,
                 showtime_count=sum(len(f.showtimes) for f in films))


# ---- rendering -------------------------------------------------------------

def _range(a: date, b: date) -> str:
    if a.month == b.month:
        return f"{a.strftime('%B')} {a.day}–{b.day}"
    return f"{a.strftime('%B')} {a.day} – {b.strftime('%B')} {b.day}"


def day_heading(d: date) -> str:
    return f"{d.strftime('%A')}, {d.month}/{d.day}"


def display_name(slug: str) -> str:
    """The theater as the Digest names it: chains by chain, "Alamo", short names otherwise."""
    t = load_theaters().get(slug) or {}
    short = t.get("short_name") or slug
    if t.get("multiplex"):
        return short.split()[0]            # "AMC", "Regal"
    if short.startswith("Alamo"):
        return "Alamo"
    if slug == "lockheed-martin-imax":
        return "Air and Space Museum IMAX"
    return short


def where(f: Film, day: date | None = None) -> str:
    slugs = [s["theater"] for s in f.showtimes if day is None or local_dt(s["start_at"]).date() == day]
    names: list[str] = []
    for s in slugs:
        n = display_name(s)
        if n not in names:
            names.append(n)
    if len(names) >= LOTS:
        return "Lots of Theaters"
    return " and ".join(names)


def film_line(f: Film, day: date | None = None, site: str = "https://damovies.org") -> str:
    title = html_mod.unescape(f.title)
    if f.gauge:
        title += f" ({f.gauge})"
    if f.free:
        title += " (free!)"
    link = f.url if f.url and where(f, day) != "Lots of Theaters" else f"{site}/week/{(day or f.days[0]).isoformat()}"
    return f"- [{title}]({link}) @ {where(f, day)}"


def render_markdown(issue: Issue, site: str = "https://damovies.org", contact: str | None = None) -> str:
    out: list[str] = []
    if issue.specials:
        out.append("# Weekly Specials")
        out.append("")
        out.extend(film_line(f, None, site) for f in issue.specials)
        out.append("")
        out.append("---")
        out.append("")
    for heading, days in (("This Weekend:", issue.weekend), ("Next Week:", issue.next_week)):
        if not days:
            continue
        out.append(f"# {heading}")
        out.append("")
        for d, films in days.items():
            if not films:
                continue
            out.append(f"## {day_heading(d)}")
            out.append("")
            out.extend(film_line(f, d, site) for f in films)
            out.append("")
        out.append("---")
        out.append("")
    out.append(f"Every showtime, with filters by theater and format: [{site.replace('https://', '')}]({site}).")
    out.append("")
    if contact:
        out.append(f"Did I miss something? Have a movie you want listed? Send me a note at {contact}!")
        out.append("")
    return "\n".join(out).rstrip() + "\n"


def _film_html(f: Film, day: date | None, site: str) -> str:
    """The film_line as HTML: <a>Title</a> @ Theater."""
    line = film_line(f, day, site)[2:]                     # drop the "- "
    m = re.match(r"\[(.+?)\]\((.+?)\) @ (.+)$", line)
    assert m, line
    title, link, venue = m.groups()
    return f'<a href="{html_mod.escape(link, quote=True)}">{html_mod.escape(title, quote=False)}</a> @ {html_mod.escape(venue, quote=False)}'


def render_email_html(issue: Issue, site: str = "https://damovies.org", contact: str | None = None) -> str:
    """The issue as compact HTML for the email: one film per line, tight spacing.

    Buttondown's Markdown lists take its template's list spacing, which the
    free plan cannot restyle, so the body is HTML with the spacing inline.
    Markdown passes block HTML through untouched.
    """
    H2 = 'style="font-size:19px;line-height:1.2;margin:22px 0 6px 0;"'
    H3 = 'style="font-size:15px;line-height:1.2;margin:14px 0 2px 0;"'
    P = 'style="margin:0 0 4px 0;line-height:1.45;"'
    SMALL = 'style="margin:0 0 4px 0;font-size:12px;line-height:1.4;color:#6b6457;"'
    out: list[str] = []
    if issue.specials:
        out.append(f"<h2 {H2}>Weekly Specials</h2>")
        out.append(f"<p {P}>" + "<br>\n".join(_film_html(f, None, site) for f in issue.specials) + "</p>")
        out.append('<hr style="border:0;border-top:1px solid #ddd;margin:18px 0;">')
    for heading, days in (("This Weekend:", issue.weekend), ("Next Week:", issue.next_week)):
        if not days:
            continue
        out.append(f"<h2 {H2}>{heading}</h2>")
        for d, films in days.items():
            if not films:
                continue
            out.append(f"<h3 {H3}>{day_heading(d)}</h3>")
            out.append(f"<p {P}>" + "<br>\n".join(_film_html(f, d, site) for f in films) + "</p>")
        out.append('<hr style="border:0;border-top:1px solid #ddd;margin:18px 0;">')
    out.append(f'<p {SMALL}>Every showtime, with filters by theater and format: <a href="{site}" style="color:#6b6457;">{site.replace("https://", "")}</a>.</p>')
    if contact:
        out.append(f"<p {SMALL}>Did I miss something? Have a movie you want listed? Send me a note at {html_mod.escape(contact)}!</p>")
    return "\n".join(out) + "\n"


def render_html(issue: Issue, site: str = "https://damovies.org", contact: str | None = None) -> str:
    """A plain preview of the issue for the workflow's artifacts and the `--out` file."""
    md = render_markdown(issue, site, contact)
    body = []
    for block in md.split("\n\n"):
        block = block.strip()
        if not block:
            continue
        if block.startswith("## "):
            body.append(f"<h2>{_inline(block[3:])}</h2>")
        elif block.startswith("# "):
            body.append(f"<h1>{_inline(block[2:])}</h1>")
        elif block == "---":
            body.append("<hr>")
        elif all(line.startswith("- ") for line in block.splitlines()):
            body.append("<ul>" + "".join(f"<li>{_inline(l[2:])}</li>" for l in block.splitlines()) + "</ul>")
        else:
            body.append(f"<p>{_inline(block)}</p>")
    return ("<!doctype html><meta charset=utf-8><title>" + html_mod.escape(issue.title) + "</title>"
            "<style>body{max-width:40em;margin:2em auto;font:16px/1.5 Georgia,serif;color:#222}h1{font-size:1.4em}h2{font-size:1.1em}</style>"
            f"<p><strong>{html_mod.escape(issue.title)}</strong><br>{html_mod.escape(issue.subtitle)}</p>" + "\n".join(body))


def _inline(md: str) -> str:
    s = html_mod.escape(md, quote=False)
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    return s.replace("\n", "<br>")

"""Turn the coming days' screenings into the newsletter issue (pure functions, no I/O).

The format follows the original DC Movie Digest on Substack: short. One line
per film, "Title @ Theater", linked to the theater's own page. Two editions go
out each week (EDITIONS below), plus the older ten-day digest:

    week     (sent Sunday)     # Weekly Specials   # This Week:     Monday … Sunday
    weekend  (sent Thursday)   # Weekend Specials  # This Weekend:  Friday … Sunday
    digest   (by hand)         # Weekly Specials   # This Weekend:  # Next Week:  (ten days)

Specials are films running several days or at several theaters; the daily
sections have one list per day.

No showtimes, posters or blurbs: those are on the site. Only repertory
screenings make the daily lists (older films, film prints, series and special
events, free shows); multiplexes appear only through their special screenings.

    issue = build_issue(rows, start=date(2026, 10, 16), days=3, edition="weekend")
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
PER_DAY = 8               # longest daily list
PER_THEATER = 2           # most films one theater gets in a day's list
SPECIAL_DAYS = 4          # a run this long is a Weekly Special rather than a daily entry
SPECIAL_THEATERS = 3      # …as is a film playing at this many theaters
MAX_SPECIALS = 6          # the rest of the candidates go back into the daily lists
MIN_RUNTIME = 60          # shorter films (the museum IMAX documentaries) are left out
LOTS = 3                  # "Lots of Theaters" from this many distinct names
# Labels theaters or our scrapers use as catch-alls, not programmes.
GENERIC_SERIES = {"new releases", "special engagements", "repertory", "re-release", "fathom events"}
# The issues: how many days each covers, its subject, its specials heading and
# the heading of its daily lists (None: the digest's This Weekend / Next Week split).
EDITIONS: dict[str, dict[str, Any]] = {
    "week":    {"days": 7,    "title": "Movies in DC this week",    "specials": "Weekly Specials",  "daily": "This Week"},
    "weekend": {"days": 3,    "title": "Movies in DC this weekend", "specials": "Weekend Specials", "daily": "This Weekend"},
    "digest":  {"days": DAYS, "title": "Movies in DC",              "specials": "Weekly Specials",  "daily": None},
}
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
    edition: str = "digest"

    @property
    def title(self) -> str:
        return f"{EDITIONS[self.edition]['title']}: {_range(self.start, self.end)}"

    @property
    def specials_heading(self) -> str:
        return EDITIONS[self.edition]["specials"]

    def sections(self) -> list[tuple[str, dict[date, list[Film]]]]:
        """The daily sections in order: one for the week and weekend editions, two for the digest."""
        daily = EDITIONS[self.edition]["daily"]
        if daily is None:
            return [("This Weekend", self.weekend), ("Next Week", self.next_week)]
        merged = {**self.weekend, **self.next_week}
        return [(daily, {d: merged[d] for d in sorted(merged)})]

    @property
    def subtitle(self) -> str:
        names = [f.title for f in self.specials]
        for _, days in self.sections():
            for films in days.values():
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


def pick_for_day(ranked: list[Film], day: date) -> list[Film]:
    """The day's list from films ranked best first: at most PER_DAY films and
    PER_THEATER per theater, so one busy house cannot fill the day. A film
    playing at several theaters that day counts against the first with room,
    and is passed over only when all of them are full."""
    picked: list[Film] = []
    used: dict[str, int] = defaultdict(int)
    for f in ranked:
        if len(picked) == PER_DAY:
            break
        here: list[str] = []
        for s in f.showtimes:
            if local_dt(s["start_at"]).date() == day and s["theater"] not in here:
                here.append(s["theater"])
        room = next((t for t in here if used[t] < PER_THEATER), None)
        if room is None:
            continue
        used[room] += 1
        picked.append(f)
    return picked


def build_issue(rows: Iterable[dict[str, Any]], start: date, days: int = DAYS, edition: str = "digest") -> Issue:
    if edition not in EDITIONS:
        raise ValueError(f"unknown edition {edition!r} (one of {', '.join(EDITIONS)})")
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
    # in a short issue a film playing every day of it is a special (all three days of a weekend)
    run_days = min(SPECIAL_DAYS, days)
    candidates = [f for f in listed if len(f.days) >= run_days or len(f.theaters) >= SPECIAL_THEATERS]
    candidates.sort(key=lambda f: (-f.score(year_now), -len(f.days), f.title))
    specials = candidates[:MAX_SPECIALS]
    daily = [f for f in listed if f not in specials]

    by_day: dict[date, list[Film]] = defaultdict(list)
    for f in daily:
        for d in f.days:
            by_day[d].append(f)
    for d, fs in by_day.items():
        fs.sort(key=lambda f: (-f.score(year_now), next(s["start_at"] for s in f.showtimes if local_dt(s["start_at"]).date() == d)))
        fs[:] = pick_for_day(fs, d)

    first_monday = next((start + timedelta(days=i) for i in range(7) if (start + timedelta(days=i)).weekday() == 0), None)
    weekend = {d: by_day[d] for d in sorted(by_day) if first_monday is None or d < first_monday}
    next_week = {d: by_day[d] for d in sorted(by_day) if first_monday is not None and d >= first_monday}

    return Issue(start=start, end=end, films=films, specials=specials, weekend=weekend, next_week=next_week,
                 showtime_count=sum(len(f.showtimes) for f in films), edition=edition)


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
        out.append(f"# {issue.specials_heading}")
        out.append("")
        out.extend(film_line(f, None, site) for f in issue.specials)
        out.append("")
        out.append("---")
        out.append("")
    for heading, days in issue.sections():
        if not days:
            continue
        out.append(f"# {heading}:")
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


# --- the email's look: the site's palette, inline so every mail client keeps it
SERIF = "Georgia,'Times New Roman',serif"
MONO = "'JetBrains Mono',Menlo,Consolas,'Courier New',monospace"
INK = "#222018"       # body text on the cream card
MUTED = "#6b6457"
AMBER = "#f2b134"
CRIMSON = "#c1121f"
SCREEN = "#141210"


def film_link(f: Film, day: date | None, site: str) -> str:
    """Where a film line points: the theater's page, or the site's week when it plays at many theaters."""
    return f.url if f.url and where(f, day) != "Lots of Theaters" else f"{site}/week/{(day or f.days[0]).isoformat()}"


def _badge(text: str, *, fill: bool = False) -> str:
    base = f"display:inline-block;font-family:{MONO};font-size:10px;line-height:1;letter-spacing:.08em;text-transform:uppercase;padding:2px 4px;margin-left:5px;vertical-align:middle;border-radius:0;"
    look = f"background:{AMBER};color:{SCREEN};border:1px solid {AMBER};" if fill else f"color:{CRIMSON};border:1px solid {CRIMSON};"
    return f'<span style="{base}{look}">{text}</span>'


def _film_html(f: Film, day: date | None, site: str) -> str:
    """One film line: the title linked, a print or free badge, then the theater in small mono."""
    title = html_mod.escape(html_mod.unescape(f.title), quote=False)
    link = html_mod.escape(film_link(f, day, site), quote=True)
    out = f'<a href="{link}" style="color:{SCREEN};text-decoration:none;border-bottom:1px solid {AMBER};">{title}</a>'
    # a real space before each badge: mail clients drop the span's margin
    if f.gauge:
        out += " " + _badge(f.gauge)
    if f.free:
        out += " " + _badge("free", fill=True)
    out += f'<span style="font-family:{MONO};font-size:12px;color:{MUTED};"> &nbsp;@ {html_mod.escape(where(f, day), quote=False)}</span>'
    return out


def render_email_html(issue: Issue, site: str = "https://damovies.org", contact: str | None = None) -> str:
    """
    The issue as HTML for the email, in the site's look: a mono crimson kicker
    and an amber rule for each section, mono day labels, one serif film line
    per film with the theater in small mono, badges for prints and free shows.
    Everything is inline (mail clients drop stylesheets); Buttondown's Markdown
    mode passes block HTML through untouched.
    """
    FILM = f'style="margin:0 0 6px 0;font-family:{SERIF};font-size:16px;line-height:1.4;color:{INK};"'
    DAY = f'style="margin:16px 0 6px 0;font-family:{MONO};font-size:12px;line-height:1.4;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:{MUTED};"'
    SMALL = f'style="margin:0 0 4px 0;font-family:{MONO};font-size:11px;line-height:1.5;color:{MUTED};"'

    def section(title: str) -> str:
        return (f'<p style="margin:26px 0 0 0;font-family:{MONO};font-size:11px;line-height:1.4;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:{CRIMSON};">{title}</p>\n'
                f'<div style="height:2px;background:{AMBER};margin:4px 0 12px 0;font-size:0;line-height:0;">&nbsp;</div>')

    out: list[str] = []
    if issue.specials:
        out.append(section(issue.specials_heading))
        out.extend(f"<p {FILM}>{_film_html(f, None, site)}</p>" for f in issue.specials)
    for heading, days in issue.sections():
        if not days:
            continue
        out.append(section(heading))
        for d, films in days.items():
            if not films:
                continue
            out.append(f"<h3 {DAY}>{day_heading(d)}</h3>")
            out.extend(f"<p {FILM}>{_film_html(f, d, site)}</p>" for f in films)
    out.append(f'<div style="height:1px;background:#e4dcc8;margin:26px 0 12px 0;font-size:0;line-height:0;">&nbsp;</div>')
    out.append(f'<p {SMALL}>Every showtime, with filters by theater and format: <a href="{site}" style="color:{MUTED};">{site.replace("https://", "")}</a>.</p>')
    if contact:
        out.append(f"<p {SMALL}>Did I miss something? Have a movie you want listed? Send me a note at {html_mod.escape(contact)}!</p>")
    # One wrapper carries the card's own background and text color, so the
    # body reads the same whatever page color Buttondown's template (or a dark
    # mail client) puts behind it. No blank lines inside: Markdown mode keeps
    # a div as one HTML block only until the first empty line.
    body = "\n".join(line for line in out if line.strip())
    return (f'<div style="background:#fbf7ee;color:{INK};padding:4px 0 8px 0;">\n{body}\n</div>\n')


DESIGN_DIR = __import__("pathlib").Path(__file__).resolve().parent / "design"


def render_html(issue: Issue, site: str = "https://damovies.org", contact: str | None = None) -> str:
    """
    A preview of the whole email (the workflow's artifact and the `--out` file):
    the design's header and footer around the body, on a page styled like
    Buttondown's Classic template, with the site's own copy of the wordmark.
    """
    header = (DESIGN_DIR / "header.html").read_text().replace("{{WORDMARK_URL}}", f"{site}/newsletter/wordmark.png").replace("{{ email.absolute_url }}", "#")
    footer = (DESIGN_DIR / "footer.html").read_text().replace("{{ unsubscribe_url }}", "#")
    return ("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
            f"<title>{html_mod.escape(issue.title)}</title>"
            "<style>body{margin:0;padding:24px 12px;background:#efe9dc;font-family:Georgia,serif;color:#222018}"
            ".card{max-width:600px;margin:0 auto;background:#fbf7ee;border:1px solid #e4dcc8}.card .body{padding:8px 28px 24px}"
            "h1.subject{font:bold 26px/1.2 Georgia,serif;color:#141210;margin:18px 0 4px}"
            ".description{font:13px/1.4 Georgia,serif;color:#6b6457;margin:0 0 10px}</style>"
            f'<div class="card">{header}<div class="body"><h1 class="subject">{html_mod.escape(issue.title)}</h1>'
            f'<p class="description">{html_mod.escape(issue.subtitle)}</p>{render_email_html(issue, site, contact)}</div>{footer}</div>')


def _inline(md: str) -> str:
    s = html_mod.escape(md, quote=False)
    s = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r'<a href="\2">\1</a>', s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    return s.replace("\n", "<br>")

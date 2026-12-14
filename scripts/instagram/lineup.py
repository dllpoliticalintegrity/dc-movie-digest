"""Choose the day's lineup and the Pick of the Day from screenings rows (pure functions, no I/O).

Every word that ends up on an image comes from a row of `public.screenings`
or from scripts/theaters.yaml. Nothing is filled in: a film without a year or
a director is shown without one, and a day without rows produces no post.

    day_post = build_day(rows, day=date(2026, 11, 24), config=load_config())
    day_post.pick        # the featured Entry, or None
    day_post.entries     # the lineup, in time order
"""
from __future__ import annotations
import html as html_mod
import re
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Iterable
import yaml
from scripts.newsletter.build import FILM_GAUGES, GAUGE_LABELS, GENERIC_SERIES, Film, build_issue, group_films, is_special, local_dt
from scripts.newsletter.build import where as newsletter_where
from scripts.shared.theaters import load_theaters

HERE = Path(__file__).resolve().parent
# Series labels that say how a film was booked, not what programme it is in.
CATCH_ALL_SERIES = GENERIC_SERIES | {"older releases", "special event", "special events", "advance screenings"}
# Only wording a theater uses to announce a restoration; prose such as
# "the restoration of the monarchy" must not match.
_RESTORATION_RE = re.compile(
    r"\b(?:(?:brand[- ])?new\s+)?(?P<k>[248]k)\s+restoration\b"
    r"|\brestored\s+in\s+(?:\w+\s+){0,2}(?P<k2>[248]k)\b"
    r"|\bnew\s+(?:digital\s+)?restoration\b",
    re.I,
)
# "David Lynch, from the novel by Barry Gifford" → "David Lynch"
_DIRECTOR_TAIL_RE = re.compile(r"[,;]?\s+(?:from|based on|adapted from|after)\s+(?:the|a|an)\b.*$", re.I)
_NORM_RE = re.compile(r"[^a-z0-9]+")


def load_config(path: Path | None = None) -> dict[str, Any]:
    return yaml.safe_load((path or HERE / "config.yaml").read_text()) or {}


def load_overrides(path: Path | None = None) -> dict[str, Any]:
    p = path or HERE / "overrides.yaml"
    data = (yaml.safe_load(p.read_text()) or {}) if p.exists() else {}
    return {str(k): v for k, v in (data.get("picks") or {}).items()}


def title_matches(title: str | None, patterns: Iterable[str] | None) -> bool:
    """Whether a film title matches any pattern. Case, spaces and punctuation are ignored;
    a pattern is the whole title ("The Third Man"), or, with * at either end, part of it ("*sneak peek*")."""
    t = norm(title)
    for p in patterns or []:
        p = (p or "").strip()
        core = norm(p.strip("*"))
        if not core:
            continue
        if p.startswith("*") and p.endswith("*") and core in t:
            return True
        if p.startswith("*") and not p.endswith("*") and t.endswith(core):
            return True
        if p.endswith("*") and not p.startswith("*") and t.startswith(core):
            return True
        if t == core:
            return True
    return False


def load_span_overrides(kind: str, start: date, path: Path | None = None) -> dict[str, list[str]]:
    """include / exclude for one week or weekend carousel, from overrides.yaml (keyed by its first day)."""
    p = path or HERE / "overrides.yaml"
    data = (yaml.safe_load(p.read_text()) or {}) if p.exists() else {}
    entry = ((data.get(kind) or {}).get(start.isoformat())) or {}
    return {"include": list(entry.get("include") or []), "exclude": list(entry.get("exclude") or [])}


def norm(s: str | None) -> str:
    return _NORM_RE.sub("", (s or "").lower())


def restoration_label(row: dict[str, Any]) -> str | None:
    """"4K Restoration" when the theater's own text announces one, else None."""
    for key in ("title", "series", "description"):
        m = _RESTORATION_RE.search(row.get(key) or "")
        if m:
            k = m.group("k") or m.group("k2")
            return f"{k.upper()} Restoration" if k else "New Restoration"
    return None


def clean_director(raw: str | None) -> str | None:
    """The director as listed, without a trailing source credit; three or more become "A, B + 1"."""
    if not raw or not raw.strip():
        return None
    names = [n.strip() for n in _DIRECTOR_TAIL_RE.sub("", raw.strip()).split(",") if n.strip()]
    if not names:
        return None
    if len(names) > 2:
        return f"{names[0]}, {names[1]} + {len(names) - 2}"
    return ", ".join(names)


def clock(dt: datetime) -> str:
    """7:00 PM"""
    return dt.strftime("%I:%M %p").lstrip("0")


def is_free(row: dict[str, Any]) -> bool:
    return (row.get("cost_text") or "").strip().lower().startswith("free")


def is_sold_out(row: dict[str, Any]) -> bool:
    return (row.get("cost_text") or "").strip().lower().startswith("sold out")


@dataclass
class Stop:
    """One film at one theater on the day."""
    slug: str
    rows: list[dict[str, Any]]

    @property
    def theater(self) -> dict[str, Any]:
        return load_theaters().get(self.slug) or {}

    @property
    def name(self) -> str:
        return self.theater.get("short_name") or self.slug

    @property
    def neighborhood(self) -> str | None:
        return self.theater.get("neighborhood") or None

    @property
    def multiplex(self) -> bool:
        return bool(self.theater.get("multiplex"))

    @property
    def times(self) -> list[datetime]:
        return [local_dt(r["start_at"]) for r in self.rows]

    @property
    def gauge(self) -> str | None:
        """The film gauge, when every showing here today is on that gauge."""
        formats = {r.get("format") for r in self.rows}
        f = next(iter(formats)) if len(formats) == 1 else None
        return GAUGE_LABELS[f] if f in FILM_GAUGES else None

    @property
    def imax(self) -> bool:
        return all(r.get("format") == "imax" for r in self.rows)

    @property
    def restoration(self) -> str | None:
        return next((lbl for lbl in map(restoration_label, self.rows) if lbl), None)

    @property
    def free(self) -> bool:
        return all(is_free(r) for r in self.rows)

    @property
    def flags(self) -> set[str]:
        out = set()
        if self.gauge:
            out.add("film_print")
        if self.restoration:
            out.add("restoration")
        if self.free and not self.multiplex:
            out.add("free")
        return out


@dataclass
class Entry:
    """A film in the day's lineup, with the theaters showing it."""
    title: str
    year: int | None
    stops: list[Stop]
    film_flags: set[str] = field(default_factory=set)
    series: str | None = None
    score: int = 0
    scored: set[str] = field(default_factory=set)   # what the score counts

    @property
    def key(self) -> str:
        return f"{norm(self.title)}|{self.year or ''}"

    @property
    def rows(self) -> list[dict[str, Any]]:
        return sorted((r for s in self.stops for r in s.rows), key=lambda r: r["start_at"])

    @property
    def first(self) -> datetime:
        return local_dt(self.rows[0]["start_at"])

    @property
    def director(self) -> str | None:
        return next((d for d in (clean_director(r.get("director")) for r in self.rows) if d), None)

    @property
    def flags(self) -> set[str]:
        return self.film_flags | set().union(*(s.flags for s in self.stops))

    @property
    def best_stop(self) -> Stop:
        """The theater to feature: a print first, then a restoration, a repertory house, the earliest show."""
        return min(self.stops, key=lambda s: (not s.gauge, not s.restoration, s.multiplex, s.rows[0]["start_at"]))

    @property
    def tmdb_poster(self) -> str | None:
        return next((r["tmdb_poster"] for r in self.rows if r.get("tmdb_poster")), None)

    @property
    def tmdb_id(self) -> int | None:
        return next((r["tmdb_id"] for r in self.rows if r.get("tmdb_id")), None)

    @property
    def tag(self) -> str | None:
        """The one label for a lineup row; it must hold at every theater on the row."""
        return stop_tags(self.stops)[0] if stop_tags(self.stops) else None

    @property
    def where(self) -> str:
        names = [s.name for s in self.stops]
        if len(names) == 1:
            return names[0]
        if len(names) == 2:
            return f"{names[0]} + {names[1]}"
        chains = {n.split()[0] for n in names}
        return f"{chains.pop()} · {len(names)} theaters" if len(chains) == 1 else f"{len(names)} theaters"


def stop_tags(stops: list[Stop]) -> list[str]:
    """Labels true of every given theater's showings, most notable first."""
    out: list[str] = []
    gauges = {s.gauge for s in stops}
    if len(gauges) == 1 and None not in gauges:
        out.append(gauges.pop())
    restorations = {s.restoration for s in stops}
    if len(restorations) == 1 and None not in restorations:
        out.append(restorations.pop())
    if all(s.imax for s in stops):
        out.append("IMAX")
    if all(s.free for s in stops):
        out.append("Free")
    return out


@dataclass
class DayPost:
    day: date
    entries: list[Entry]
    pick: Entry | None
    pick_stop: Stop | None = None   # the theater the pick image features
    pick_reason: str = ""
    skipped: str | None = None      # why there is no post, when there is none
    notes: list[str] = field(default_factory=list)


def _stops(rows: list[dict[str, Any]]) -> list[Stop]:
    by: dict[str, list[dict[str, Any]]] = {}
    for r in sorted(rows, key=lambda r: r["start_at"]):
        by.setdefault(r["theater"], []).append(r)
    return [Stop(slug, rs) for slug, rs in by.items()]


def _entry(film: Film, day: date, cfg: dict[str, Any]) -> Entry | None:
    today = [r for r in film.showtimes if local_dt(r["start_at"]).date() == day and not is_sold_out(r)]
    if not today:
        return None
    lineup_cfg, pick_cfg = cfg.get("lineup") or {}, cfg.get("pick") or {}
    if title_matches(film.title, lineup_cfg.get("exclude")):
        return None
    forced = title_matches(film.title, lineup_cfg.get("_force"))   # chosen by hand: listed whatever the rule says
    include = set(lineup_cfg.get("include") or [])
    min_runtime = lineup_cfg.get("min_runtime_min") or 0
    if film.runtime_min and film.runtime_min < min_runtime and not forced:
        return None
    stops = _stops(today)
    repertory = any(not s.multiplex for s in stops)

    film_flags: set[str] = set()
    if film.year is not None and film.year <= day.year - (lineup_cfg.get("older_film_years") or 2):
        film_flags.add("older_film")
    if film.days == [day] and repertory:
        film_flags.add("one_night_only")

    if not (film_flags & include) and not forced:
        # Listed only for what some theaters offer (a print, a restoration, a free show): keep those theaters.
        stops = [s for s in stops if s.flags & include]
        if not stops:
            return None

    series = next((r["series"] for s in stops for r in s.rows if r.get("series") and r["series"].lower() not in CATCH_ALL_SERIES), None)
    entry = Entry(title=html_mod.unescape(film.title).strip(), year=film.year, stops=stops, film_flags=film_flags, series=series)
    weights = pick_cfg.get("weights") or {}
    best = entry.best_stop
    scored = set(film_flags) | best.flags
    if series:
        scored.add("series")
    if not best.multiplex:
        scored.add("repertory_house")
    entry.scored = scored
    entry.score = sum(int(weights.get(f, 0)) for f in scored)
    return entry


def _find(entries: list[Entry], title: str, theater: str | None) -> Entry | None:
    for e in entries:
        if norm(e.title) == norm(title) and (not theater or any(s.slug == theater for s in e.stops)):
            return e
    return None


def build_day(rows: Iterable[dict[str, Any]], day: date, config: dict[str, Any] | None = None,
              override: dict[str, Any] | None = None) -> DayPost:
    """The lineup and the pick for `day` from rows covering the window around it."""
    cfg = config if config is not None else load_config()
    theaters = load_theaters()
    lineup_cfg, pick_cfg = cfg.get("lineup") or {}, cfg.get("pick") or {}
    window = pick_cfg.get("one_night_window") or {}
    first = day - timedelta(days=int(window.get("days_before", 7)))
    last = day + timedelta(days=int(window.get("days_after", 14)))

    kept = []
    for r in rows:
        if not r.get("title") or not r.get("start_at") or not r.get("theater"):
            continue
        t = theaters.get(r["theater"])
        if t is None or not t.get("enabled", True):
            continue
        if not (first <= local_dt(r["start_at"]).date() <= last):
            continue
        if t.get("multiplex") and not is_special(r, day.year) and not title_matches(r["title"], lineup_cfg.get("_force")):
            continue
        kept.append(r)

    if not any(local_dt(r["start_at"]).date() == day for r in kept):
        return DayPost(day=day, entries=[], pick=None, skipped=f"no screenings in the data for {day.isoformat()}")

    entries = [e for e in (_entry(f, day, cfg) for f in group_films(kept)) if e is not None]
    if not entries:
        return DayPost(day=day, entries=[], pick=None,
                       skipped=f"screenings exist for {day.isoformat()} but none meets the lineup rule (lineup.include in config.yaml)")

    notes: list[str] = []
    per_slide = int(lineup_cfg.get("per_slide") or 6)
    room = per_slide * (int(lineup_cfg.get("max_images") or 10) - 1)
    if len(entries) > room:
        notes.append(f"{len(entries)} films qualify; the lineup keeps the {room} with the highest score")
        entries = sorted(entries, key=lambda e: (-e.score, e.first, e.title))[:room]
    entries.sort(key=lambda e: (e.first, e.title))

    pick, stop, reason = None, None, ""
    if override and override.get("title"):
        pick = _find(entries, str(override["title"]), override.get("theater"))
        if pick:
            reason = "manual override"
            stop = next((s for s in pick.stops if s.slug == override.get("theater")), None)
        else:
            notes.append(f"override {override['title']!r} matches no film in today's lineup; using the rule instead")
    if pick is None:
        evening = int(pick_cfg.get("evening_from_hour") or 17)
        pick = max(entries, key=lambda e: (
            e.score, bool(e.tmdb_poster), not e.best_stop.multiplex,
            any(t.hour >= evening for t in e.best_stop.times), [-ord(c) for c in e.title.lower()]))
        weights = pick_cfg.get("weights") or {}
        why = sorted(pick.scored, key=lambda f: (-int(weights.get(f, 0)), f))
        reason = f"score {pick.score}: " + ", ".join(f"{f} +{weights.get(f, 0)}" for f in why if weights.get(f))
    return DayPost(day=day, entries=entries, pick=pick, pick_stop=stop or pick.best_stop, pick_reason=reason, notes=notes)


@dataclass
class Highlight:
    """A film in the week's highlights, on the day it is most worth seeing."""
    entry: Entry
    day: date
    more_days: int = 0      # other days this week the film is also listed

    @property
    def tag(self) -> str | None:
        return self.entry.tag or ("One day only" if "one_night_only" in self.entry.film_flags else None)


@dataclass
class Special:
    """A film running through the span: the newsletter's "Weekly Specials" rule (a long run, or many theaters)."""
    title: str
    year: int | None
    where: str              # "AFI Silver", "AFI Silver and Suns Cinema", "Lots of Theaters"
    days: int               # days it plays within the span
    tag: str | None = None  # "35mm", "Free"

    @property
    def run(self) -> str:
        return f"{self.days} day{'s' if self.days != 1 else ''}"


@dataclass
class WeekPost:
    start: date
    end: date
    highlights: list[Highlight]
    skipped: str | None = None
    kind: str = "week"      # "week" or "weekend"; also the prefix of its files
    specials: list[Special] = field(default_factory=list)
    runners_up: list[Highlight] = field(default_factory=list)   # qualified, but not in the carousel (best first)
    notes: list[str] = field(default_factory=list)

    @property
    def label(self) -> str:
        return "This weekend" if self.kind == "weekend" else "This week"


def _span(rows: Iterable[dict[str, Any]], start: date, end: date, cfg: dict[str, Any], kind: str,
          include: Iterable[str] = (), exclude: Iterable[str] = ()) -> WeekPost:
    """The best-scoring films from `start` through `end`, each on its best day, in date order.

    Every day is chosen with the same lineup rule as the daily post; a film
    listed on several days appears once, on the day it scores highest (the
    earliest of those), with a note of how many other days it plays.

    `include`: titles that get a slide whatever the rule says, ahead of the
    rest (as long as they play in the span). `exclude`: titles that get no
    slide and are left off the cover. Both are matched with title_matches.
    """
    rows = list(rows)
    include, exclude = [p for p in include if p], [p for p in exclude if p]
    notes: list[str] = []
    specials = [s for s in weekly_specials(rows, start, end, cfg, kind) if not title_matches(s.title, exclude)]
    taken = {f"{norm(s.title)}|{s.year or ''}" for s in specials if not title_matches(s.title, include)}   # on the cover only

    def collect(day_cfg: dict[str, Any], keep) -> dict[str, Highlight]:
        found: dict[str, Highlight] = {}
        for offset in range((end - start).days + 1):
            day = start + timedelta(days=offset)
            for e in build_day(rows, day, day_cfg).entries:
                if not keep(e):
                    continue
                h = found.get(e.key)
                if h is None:
                    found[e.key] = Highlight(entry=e, day=day)
                else:
                    h.more_days += 1
                    if e.score > h.entry.score:
                        h.entry, h.day = e, day
        return found

    chosen: dict[str, Highlight] = {}
    if include:
        forced_cfg = {**cfg, "lineup": {**(cfg.get("lineup") or {}), "_force": include}}
        chosen = collect(forced_cfg, lambda e: title_matches(e.title, include) and not title_matches(e.title, exclude))
        for p in include:
            if not any(title_matches(h.entry.title, [p]) for h in chosen.values()):
                notes.append(f"{kind}: include {p!r} matches no film from {start.isoformat()} through {end.isoformat()}")
    best = collect(cfg, lambda e: e.key not in taken and e.key not in chosen and not title_matches(e.title, exclude))
    if not best and not specials and not chosen:
        return WeekPost(start=start, end=end, highlights=[], kind=kind, notes=notes,
                        skipped=f"no film from {start.isoformat()} through {end.isoformat()} meets the lineup rule")
    limit = max(int((cfg.get(kind) or {}).get("max_films") or 12), len(chosen))
    ranked = sorted(best.values(), key=lambda h: (-h.entry.score, h.entry.first, h.entry.title))
    top = list(chosen.values()) + ranked[:max(0, limit - len(chosen))]
    top.sort(key=lambda h: (h.entry.first, h.entry.title))
    return WeekPost(start=start, end=end, highlights=top, kind=kind, specials=specials,
                    runners_up=ranked[max(0, limit - len(chosen)):], notes=notes)


def weekly_specials(rows: list[dict[str, Any]], start: date, end: date, cfg: dict[str, Any], kind: str) -> list[Special]:
    """The newsletter's Weekly Specials for the week from `start`, as far as they play from `start` through `end`."""
    limit = int((cfg.get(kind) or {}).get("max_specials", 6))
    if limit <= 0:
        return []
    issue = build_issue(rows, start, days=7)
    out: list[Special] = []
    for f in issue.specials:
        shows = [s for s in f.showtimes if start <= local_dt(s["start_at"]).date() <= end]
        if not shows:
            continue
        sub = Film(title=f.title, year=f.year, showtimes=shows)
        days = {local_dt(s["start_at"]).date() for s in shows}
        # a tag only when every showing in the span has it: not "Free" for a film one of fifteen theaters shows free
        formats = {s.get("format") for s in shows}
        gauge = GAUGE_LABELS[next(iter(formats))] if len(formats) == 1 and next(iter(formats)) in FILM_GAUGES else None
        free = all(is_free(s) for s in shows)
        out.append(Special(title=html_mod.unescape(f.title).strip(), year=f.year, where=newsletter_where(sub), days=len(days),
                           tag=gauge or ("Free" if free else None)))
    return out[:limit]


def build_week(rows: Iterable[dict[str, Any]], start: date, config: dict[str, Any] | None = None,
               include: Iterable[str] = (), exclude: Iterable[str] = ()) -> WeekPost:
    """Highlights of the week from `start` (week.days days, `start` included)."""
    cfg = config if config is not None else load_config()
    days = int((cfg.get("week") or {}).get("days") or 7)
    return _span(rows, start, start + timedelta(days=days - 1), cfg, "week", include, exclude)


def weekend_of(day: date) -> tuple[date, date]:
    """Friday through Sunday: the weekend under way on a Friday, Saturday or Sunday
    (from `day` on, since earlier days are over), otherwise the coming one."""
    weekday = day.weekday()          # Monday 0 … Friday 4 … Sunday 6
    if weekday >= 4:
        return day, day + timedelta(days=6 - weekday)
    friday = day + timedelta(days=4 - weekday)
    return friday, friday + timedelta(days=2)


def build_weekend(rows: Iterable[dict[str, Any]], day: date, config: dict[str, Any] | None = None,
                  include: Iterable[str] = (), exclude: Iterable[str] = ()) -> WeekPost:
    """Highlights of the weekend (Friday, Saturday, Sunday) on or after `day`."""
    cfg = config if config is not None else load_config()
    start, end = weekend_of(day)
    return _span(rows, start, end, cfg, "weekend", include, exclude)

"""TMDB enrichment: give every upcoming screening its film's TMDB poster, and
fill year / director where the theater listed the film bare.

Runs after the scrapers when TMDB_API_KEY is set. Each distinct film (title +
year) is looked up once and the result is written to all of its rows.
Matching is conservative: the title must closely match one of the first three
search hits. A non-match is recorded as tmdb_id = 0 so it is not retried
every day.

The poster goes into its own column, tmdb_poster, which the daily scrape
never writes, so it survives re-scrapes. Rows matched before that column
existed are backfilled from /movie/{id}.

    python -m scripts.enrich.tmdb --limit 150 [--dry-run]
"""
from __future__ import annotations
import argparse
import logging
import os
import re
from datetime import datetime, timezone
from difflib import SequenceMatcher
from typing import Any, Callable
import requests
from scripts.shared.supabase import get_supabase_client, execute

log = logging.getLogger(__name__)

API = "https://api.themoviedb.org/3"
IMG = "https://image.tmdb.org/t/p/w342"
NO_MATCH = 0
PAGE = 1000          # Supabase's response cap
UPDATE_CHUNK = 200   # ids per update request
_NORM_RE = re.compile(r"[^a-z0-9]+")


def _norm(s: str) -> str:
    return _NORM_RE.sub(" ", (s or "").lower()).strip()


def title_matches(a: str, b: str) -> bool:
    return SequenceMatcher(None, _norm(a), _norm(b)).ratio() >= 0.85


def poster_url(path: str | None) -> str | None:
    return IMG + path if path else None


def search(title: str, year: int | None, api_key: str) -> dict[str, Any] | None:
    params: dict[str, Any] = {"api_key": api_key, "query": title, "include_adult": "false"}
    if year:
        params["year"] = year
    r = requests.get(f"{API}/search/movie", params=params, timeout=30)
    r.raise_for_status()
    results = r.json().get("results") or []
    for hit in results[:3]:
        if title_matches(title, hit.get("title") or "") or title_matches(title, hit.get("original_title") or ""):
            return hit
    return None


def director_of(tmdb_id: int, api_key: str) -> str | None:
    r = requests.get(f"{API}/movie/{tmdb_id}/credits", params={"api_key": api_key}, timeout=30)
    if not r.ok:
        return None
    names = [c.get("name") for c in r.json().get("crew") or [] if c.get("job") == "Director" and c.get("name")]
    return ", ".join(names) or None


def poster_for(tmdb_id: int, api_key: str) -> str | None:
    """Poster of an already-matched film."""
    r = requests.get(f"{API}/movie/{tmdb_id}", params={"api_key": api_key}, timeout=30)
    if not r.ok:
        return None
    return poster_url(r.json().get("poster_path"))


def enrichment_for(row: dict[str, Any], api_key: str, with_poster_column: bool = True) -> dict[str, Any]:
    """Columns to update for one film (possibly just tmdb_id=0)."""
    hit = search(row["title"], row.get("film_year"), api_key)
    if not hit:
        return {"tmdb_id": NO_MATCH}
    update: dict[str, Any] = {"tmdb_id": int(hit["id"])}
    poster = poster_url(hit.get("poster_path"))
    if poster and with_poster_column:
        update["tmdb_poster"] = poster
    release = hit.get("release_date") or ""
    if not row.get("film_year") and release[:4].isdigit():
        update["film_year"] = int(release[:4])
    if not row.get("poster_url") and poster:
        update["poster_url"] = poster
    if not row.get("director"):
        d = director_of(int(hit["id"]), api_key)
        if d:
            update["director"] = d
    return update


def fetch_all(build: Callable[[], Any], cap: int = 20000) -> list[dict[str, Any]]:
    """Page through a query 1,000 rows at a time."""
    out: list[dict[str, Any]] = []
    for start in range(0, cap, PAGE):
        rows = execute(build().range(start, start + PAGE - 1)).data or []
        out.extend(rows)
        if len(rows) < PAGE:
            break
    return out


def update_ids(sb, ids: list[str], update: dict[str, Any]) -> None:
    for i in range(0, len(ids), UPDATE_CHUNK):
        execute(sb.table("screenings").update(update).in_("id", ids[i:i + UPDATE_CHUNK]))


def has_poster_column(sb) -> bool:
    try:
        execute(sb.table("screenings").select("tmdb_poster").limit(1))
        return True
    except Exception as e:  # PostgREST answers 400 for an unknown column
        msg = "tmdb: column screenings.tmdb_poster is missing; apply supabase/migrations/20261009130000_tmdb_poster.sql"
        log.warning("%s (%s)", msg, e)
        print(f"::warning::{msg}", flush=True)
        return False


# Scrapers that send the theater's own TMDB id. Their rows never reach the title
# search (it only looks at rows without an id), so the year, poster and director
# come from that id instead. Like the search, this only fills gaps: a year the
# theater states ("Carmen Encore (2026)") is kept.
ID_SOURCES = ("look",)


def details_for(tmdb_id: int, api_key: str, append: str | None = None) -> dict[str, Any] | None:
    params = {"api_key": api_key}
    if append:
        params["append_to_response"] = append
    r = requests.get(f"{API}/movie/{tmdb_id}", params=params, timeout=30)
    return r.json() if r.ok else None


# Release-date types in TMDB's /release_dates, in the order a US rating is taken from.
_RATING_TYPES = (3, 2, 1, 4, 5, 6)   # theatrical, limited, premiere, digital, physical, TV


def classification_of(details: dict[str, Any]) -> tuple[list[str], str | None]:
    """A film's TMDB genre names and its US rating ("PG", "R"; None when TMDB has none)."""
    genres = [g["name"] for g in details.get("genres") or [] if g.get("name")]
    us = next((r for r in (details.get("release_dates") or {}).get("results") or [] if r.get("iso_3166_1") == "US"), None)
    rated = [(d.get("type"), (d.get("certification") or "").strip()) for d in (us or {}).get("release_dates") or []]
    rated = [(t, c) for t, c in rated if c]
    for kind in _RATING_TYPES:
        cert = next((c for t, c in rated if t == kind), None)
        if cert:
            return genres, cert
    return genres, (rated[0][1] if rated else None)


def has_classification_columns(sb) -> bool:
    try:
        execute(sb.table("screenings").select("tmdb_genres,certification").limit(1))
        return True
    except Exception as e:  # PostgREST answers 400 for an unknown column
        msg = "tmdb: columns screenings.tmdb_genres / certification are missing; apply supabase/migrations/20261020120000_kids.sql"
        log.warning("%s (%s)", msg, e)
        print(f"::warning::{msg}", flush=True)
        return False


def fill_classification(sb, api_key: str, now: str, dry_run: bool, limit: int = 400) -> int:
    """Genres and US rating for matched films that have none yet (the site's kids filter reads them).
    A film TMDB has no genres for is stored with an empty list so it is not asked about again."""
    rows = fetch_all(lambda: sb.table("screenings").select("id,tmdb_id")
                     .gte("start_at", now).gt("tmdb_id", 0).is_("tmdb_genres", "null").order("start_at").order("id"))
    by_tmdb: dict[int, list[str]] = {}
    for r in rows:
        by_tmdb.setdefault(int(r["tmdb_id"]), []).append(r["id"])
    done = 0
    for tmdb_id, ids in list(by_tmdb.items())[:limit]:
        try:
            details = details_for(tmdb_id, api_key, append="release_dates")
        except requests.RequestException as e:
            log.warning("tmdb: classification for %s failed: %s", tmdb_id, e)
            continue
        if not details:
            continue
        genres, cert = classification_of(details)
        log.info("tmdb: id %s → genres %s, rated %s  [%d rows]", tmdb_id, genres, cert, len(ids))
        if not dry_run:
            update_ids(sb, ids, {"tmdb_genres": genres, "certification": cert})
        done += len(ids)
    if len(by_tmdb) > limit:
        log.info("tmdb: %d more films to classify next run", len(by_tmdb) - limit)
    return done


def known_id_updates(rows: list[dict[str, Any]], details: dict[str, Any], director: str | None = None,
                     with_poster_column: bool = True) -> list[tuple[list[str], dict[str, Any]]]:
    """(row ids, columns) updates that fill rows' missing year, TMDB poster, poster and director."""
    release = details.get("release_date") or ""
    year = int(release[:4]) if release[:4].isdigit() else None
    poster = poster_url(details.get("poster_path"))
    out: list[tuple[list[str], dict[str, Any]]] = []

    def add(ids: list[str], update: dict[str, Any]) -> None:
        if ids:
            out.append((ids, update))

    if year:
        add([r["id"] for r in rows if not r.get("film_year")], {"film_year": year})
    if poster and with_poster_column:
        add([r["id"] for r in rows if not r.get("tmdb_poster")], {"tmdb_poster": poster})
    if poster:
        add([r["id"] for r in rows if not r.get("poster_url")], {"poster_url": poster})
    if director:
        add([r["id"] for r in rows if not r.get("director")], {"director": director})
    return out


def fill_from_known_ids(sb, api_key: str, now: str, dry_run: bool, poster_col: bool = True) -> int:
    cols = "id,tmdb_id,film_year,director,poster_url" + (",tmdb_poster" if poster_col else "")
    rows = fetch_all(lambda: sb.table("screenings").select(cols).gte("start_at", now).gt("tmdb_id", 0)
                     .in_("source", list(ID_SOURCES)).order("id"))
    by_tmdb: dict[int, list[dict[str, Any]]] = {}
    for r in rows:
        by_tmdb.setdefault(int(r["tmdb_id"]), []).append(r)
    touched: set[str] = set()
    for tmdb_id, group in by_tmdb.items():
        try:
            details = details_for(tmdb_id, api_key)
            director = director_of(tmdb_id, api_key) if details and any(not r.get("director") for r in group) else None
        except requests.RequestException as e:
            log.warning("tmdb: details for %s failed: %s", tmdb_id, e)
            continue
        if not details:
            continue
        updates = known_id_updates(group, details, director, poster_col)
        for ids, update in updates:
            log.info("tmdb: id %s → %s  [%d rows]", tmdb_id, update, len(ids))
            if not dry_run:
                update_ids(sb, ids, update)
            touched.update(ids)
    return len(touched)


def backfill_posters(sb, api_key: str, now: str, dry_run: bool) -> int:
    """Rows matched to TMDB before the tmdb_poster column existed."""
    rows = fetch_all(lambda: sb.table("screenings").select("id,tmdb_id")
                     .gte("start_at", now).gt("tmdb_id", 0).is_("tmdb_poster", "null").order("id"))
    by_tmdb: dict[int, list[str]] = {}
    for r in rows:
        by_tmdb.setdefault(int(r["tmdb_id"]), []).append(r["id"])
    updated = 0
    for tmdb_id, ids in by_tmdb.items():
        try:
            poster = poster_for(tmdb_id, api_key)
        except requests.RequestException as e:
            log.warning("tmdb: poster for %s failed: %s", tmdb_id, e)
            continue
        if not poster:
            continue
        log.info("tmdb: poster for %s → %d rows", tmdb_id, len(ids))
        if not dry_run:
            update_ids(sb, ids, {"tmdb_poster": poster})
        updated += len(ids)
    return updated


def run(limit: int = 150, dry_run: bool = False) -> dict[str, int]:
    api_key = os.environ.get("TMDB_API_KEY")
    if not api_key:
        log.info("TMDB_API_KEY not set; skipping enrichment")
        return {"films": 0, "updated": 0, "backfilled": 0, "from_ids": 0, "classified": 0}
    sb = get_supabase_client()
    now = datetime.now(timezone.utc).isoformat()
    poster_col = has_poster_column(sb)
    from_ids = fill_from_known_ids(sb, api_key, now, dry_run, poster_col)
    backfilled = backfill_posters(sb, api_key, now, dry_run) if poster_col else 0

    rows = fetch_all(lambda: sb.table("screenings").select("id,title,film_year,director,poster_url")
                     .gte("start_at", now).is_("tmdb_id", "null").order("start_at").order("id"))
    by_film: dict[tuple[str, int | None], list[dict[str, Any]]] = {}
    for r in rows:
        by_film.setdefault((_norm(r["title"]), r.get("film_year")), []).append(r)

    updated = films = 0
    for group in list(by_film.values())[:limit]:   # soonest films first
        try:
            update = enrichment_for(group[0], api_key, with_poster_column=poster_col)
        except requests.RequestException as e:
            log.warning("tmdb: %s failed: %s", group[0]["title"], e)
            continue
        films += 1
        log.info("tmdb: %r (%s) → %s  [%d rows]", group[0]["title"], group[0].get("film_year"), update, len(group))
        if dry_run:
            continue
        # poster_url / director / year only fill gaps, so rows that already have them keep theirs
        base = {k: v for k, v in update.items() if k in ("tmdb_id", "tmdb_poster")}
        fill = {k: v for k, v in update.items() if k not in base}
        update_ids(sb, [r["id"] for r in group], base)
        for key, value in fill.items():
            ids = [r["id"] for r in group if not r.get(key)]
            if ids:
                update_ids(sb, ids, {key: value})
        updated += len(group)
    if len(by_film) > limit:
        log.info("tmdb: %d more films left for the next run", len(by_film) - limit)
    # after the search, so films it just matched are classified in the same run
    classified = fill_classification(sb, api_key, now, dry_run) if has_classification_columns(sb) else 0
    return {"films": films, "updated": updated, "backfilled": backfilled, "from_ids": from_ids, "classified": classified}


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--limit", type=int, default=150, help="most distinct films to look up per run")
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    print(run(limit=a.limit, dry_run=a.dry_run))

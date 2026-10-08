"""Optional TMDB enrichment: fill year, director and poster on upcoming
screenings whose theater did not provide them.

Runs after the scrapers when TMDB_API_KEY is set. Matching is conservative:
title (and year when known) must come back as the first search hit with a
close title match. Rows are tagged with tmdb_id so they are not re-queried;
a non-match is recorded as tmdb_id = 0.

    python -m scripts.enrich.tmdb --limit 50 [--dry-run]
"""
from __future__ import annotations
import argparse
import logging
import os
import re
from datetime import datetime, timezone
from difflib import SequenceMatcher
from typing import Any
import requests
from scripts.shared.supabase import get_supabase_client

log = logging.getLogger(__name__)

API = "https://api.themoviedb.org/3"
IMG = "https://image.tmdb.org/t/p/w342"
NO_MATCH = 0
_NORM_RE = re.compile(r"[^a-z0-9]+")


def _norm(s: str) -> str:
    return _NORM_RE.sub(" ", (s or "").lower()).strip()


def title_matches(a: str, b: str) -> bool:
    return SequenceMatcher(None, _norm(a), _norm(b)).ratio() >= 0.85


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


def enrichment_for(row: dict[str, Any], api_key: str) -> dict[str, Any]:
    """Columns to update for one screening row (possibly just tmdb_id=0)."""
    hit = search(row["title"], row.get("film_year"), api_key)
    if not hit:
        return {"tmdb_id": NO_MATCH}
    update: dict[str, Any] = {"tmdb_id": int(hit["id"])}
    release = hit.get("release_date") or ""
    if not row.get("film_year") and release[:4].isdigit():
        update["film_year"] = int(release[:4])
    if not row.get("poster_url") and hit.get("poster_path"):
        update["poster_url"] = IMG + hit["poster_path"]
    if not row.get("director"):
        d = director_of(int(hit["id"]), api_key)
        if d:
            update["director"] = d
    return update


def run(limit: int = 100, dry_run: bool = False) -> int:
    api_key = os.environ.get("TMDB_API_KEY")
    if not api_key:
        log.info("TMDB_API_KEY not set; skipping enrichment")
        return 0
    sb = get_supabase_client()
    now = datetime.now(timezone.utc).isoformat()
    rows = (
        sb.table("screenings").select("id,title,film_year,director,poster_url,tmdb_id")
        .gte("start_at", now).is_("tmdb_id", "null")
        .or_("film_year.is.null,director.is.null,poster_url.is.null")
        .order("start_at").limit(limit).execute().data or []
    )
    # one TMDB lookup per distinct film, applied to every matching row
    by_film: dict[tuple[str, int | None], list[dict[str, Any]]] = {}
    for r in rows:
        by_film.setdefault((_norm(r["title"]), r.get("film_year")), []).append(r)
    updated = 0
    for (_, _), group in by_film.items():
        try:
            update = enrichment_for(group[0], api_key)
        except requests.RequestException as e:
            log.warning("tmdb: %s failed: %s", group[0]["title"], e)
            continue
        log.info("tmdb: %r (%s) → %s", group[0]["title"], group[0].get("film_year"), update)
        if dry_run:
            continue
        for r in group:
            sb.table("screenings").update(update).eq("id", r["id"]).execute()
            updated += 1
    return updated


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--limit", type=int, default=100)
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    print({"updated": run(limit=a.limit, dry_run=a.dry_run)})

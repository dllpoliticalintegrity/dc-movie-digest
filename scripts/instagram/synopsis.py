"""Film synopses from TMDB, for the story slides, kept in a local cache.

The site's enrichment has matched most films to a TMDB id
(`screenings.tmdb_id`); a film without one is searched by title and year,
with the same conservative matching. TMDB's overview is used as written. No
TMDB_API_KEY, or no match, gives None and the slide falls back to the
theater's own description.

This product uses the TMDB API but is not endorsed or certified by TMDB.
"""
from __future__ import annotations
import json
import logging
import os
import re
import time
from pathlib import Path
import requests
from scripts.enrich import tmdb
from scripts.instagram.lineup import Entry, norm

log = logging.getLogger(__name__)
DEFAULT_CACHE = Path(__file__).resolve().parents[2] / ".cache" / "instagram" / "synopses"
MAX_AGE_S = 30 * 86400        # TMDB overviews rarely change; look again after a month


def _cached(path: Path) -> dict | None:
    try:
        if path.exists() and time.time() - path.stat().st_mtime < MAX_AGE_S:
            return json.loads(path.read_text())
    except (OSError, ValueError):
        return None
    return None


def _keep(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False))


def _movie(tmdb_id: int, api_key: str, cache_dir: Path) -> str | None:
    path = cache_dir / f"{tmdb_id}.json"
    hit = _cached(path)
    if hit is None:
        r = requests.get(f"{tmdb.API}/movie/{tmdb_id}", params={"api_key": api_key, "language": "en-US"}, timeout=30)
        if r.status_code == 404:
            hit = {"overview": None}
        else:
            r.raise_for_status()
            hit = {"overview": (r.json().get("overview") or "").strip() or None}
        _keep(path, hit)
    return hit.get("overview")


def tmdb_id_of(entry: Entry, api_key: str, cache_dir: Path) -> int | None:
    """The film's TMDB id: the site's match, else a title-and-year search (remembered, even when it finds nothing)."""
    if entry.tmdb_id:                      # 0 is the enrichment's "no match"
        return int(entry.tmdb_id)
    path = cache_dir / "search" / f"{norm(entry.title)}-{entry.year or ''}.json"
    hit = _cached(path)
    if hit is None:
        found = tmdb.search(entry.title, entry.year, api_key)
        hit = {"id": (found or {}).get("id")}
        _keep(path, hit)
    return hit.get("id")


def synopsis(entry: Entry, api_key: str | None = None, cache_dir: Path = DEFAULT_CACHE) -> str | None:
    """TMDB's overview of the film, or None."""
    api_key = api_key if api_key is not None else os.environ.get("TMDB_API_KEY", "").strip()
    if not api_key:
        return None
    try:
        tmdb_id = tmdb_id_of(entry, api_key, cache_dir)
        text = _movie(tmdb_id, api_key, cache_dir) if tmdb_id else None
    except (requests.RequestException, ValueError) as e:
        log.warning("synopsis: TMDB lookup failed for %r: %s", entry.title, e)
        return None
    return re.sub(r"\s+", " ", text).strip() if text else None


def synopses(entries: list[Entry], cache_dir: Path = DEFAULT_CACHE, api_key: str | None = None) -> dict[str, str]:
    """TMDB overviews by Entry.key, for the films that have one."""
    out: dict[str, str] = {}
    for e in entries:
        if e.key not in out:
            text = synopsis(e, api_key, cache_dir)
            if text:
                out[e.key] = text
    return out

"""Poster files for the images, from TMDB, kept in a local cache.

The site's enrichment has already matched most films to a TMDB poster
(`screenings.tmdb_poster`, at 342 px). The image needs it at 480x720, so the
same poster is fetched at 780 px. A film the site has no poster for is looked
up by title and year when TMDB_API_KEY is set, with the same conservative
matching the enrichment uses. No match means no poster: the image falls back
to its typographic layout.

This product uses the TMDB API but is not endorsed or certified by TMDB.
"""
from __future__ import annotations
import logging
import os
import re
from pathlib import Path
import requests
from scripts.enrich import tmdb
from scripts.instagram.lineup import Entry

log = logging.getLogger(__name__)
IMG = "https://image.tmdb.org/t/p"
LARGE = "w780"   # the Pick of the Day poster, shown at 480x720
THUMB = "w342"   # the small posters in the list images
DEFAULT_CACHE = Path(__file__).resolve().parents[2] / ".cache" / "instagram" / "posters"
_PATH_RE = re.compile(r"image\.tmdb\.org/t/p/[^/]+(/[A-Za-z0-9_-]+\.(?:jpg|jpeg|png))$")
MIN_BYTES = 5_000   # anything smaller is an error page, not a poster


def tmdb_path(url: str | None) -> str | None:
    """'/abc.jpg' from a TMDB image URL of any size."""
    m = _PATH_RE.search(url or "")
    return m.group(1) if m else None


def _search_path(entry: Entry, api_key: str) -> str | None:
    try:
        hit = tmdb.search(entry.title, entry.year, api_key)
    except requests.RequestException as e:
        log.warning("posters: TMDB search failed for %r: %s", entry.title, e)
        return None
    return (hit or {}).get("poster_path") or None


def poster_file(entry: Entry, cache_dir: Path = DEFAULT_CACHE, api_key: str | None = None, size: str = LARGE) -> Path | None:
    """A local poster file for the film, downloading it once; None when TMDB has none."""
    api_key = api_key if api_key is not None else os.environ.get("TMDB_API_KEY", "").strip()
    path = tmdb_path(entry.tmdb_poster)
    if not path and api_key:
        path = _search_path(entry, api_key)
    if not path:
        log.info("posters: no TMDB poster for %r (%s)", entry.title, entry.year or "no year")
        return None
    target = cache_dir / (path.lstrip("/") if size == LARGE else f"{size}/{path.lstrip('/')}")
    if target.exists() and target.stat().st_size >= MIN_BYTES:
        return target
    try:
        r = requests.get(f"{IMG}/{size}{path}", timeout=30)
    except requests.RequestException as e:
        log.warning("posters: could not download %s: %s", path, e)
        return None
    if not r.ok or not r.headers.get("content-type", "").startswith("image/") or len(r.content) < MIN_BYTES:
        log.warning("posters: TMDB answered HTTP %s for %s; using the layout without a poster", r.status_code, path)
        return None
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(r.content)
    return target


def thumbnails(entries: list[Entry], cache_dir: Path = DEFAULT_CACHE, api_key: str | None = None) -> dict[str, Path]:
    """Small poster files for the list images, by Entry.key; films without a poster are absent."""
    out: dict[str, Path] = {}
    for e in entries:
        if e.key not in out:
            f = poster_file(e, cache_dir, api_key, size=THUMB)
            if f:
                out[e.key] = f
    return out

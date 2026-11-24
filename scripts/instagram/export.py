"""Put the generated post where the website can show it: damovies.org/instagram.

    python -m scripts.instagram.export                 # today's folder under out/instagram
    python -m scripts.instagram.export --date 2026-11-27

Uploads the day's JPEGs to the public Supabase Storage bucket `instagram`
(created on the first run) and writes `latest.json` beside them, which the
/instagram page reads. Folders older than KEEP_DAYS are removed. Needs
SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. This posts nothing to Instagram.
"""
from __future__ import annotations
import argparse
import json
import logging
import os
import re
from datetime import date, datetime, timedelta
from pathlib import Path
import requests
from scripts.instagram import data
from scripts.instagram.post import PostError, Storage, load_post
from scripts.newsletter.build import ET

log = logging.getLogger(__name__)
LATEST = "latest.json"
KEEP_DAYS = 30
_DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def prune(storage: Storage, today: date, keep_days: int = KEEP_DAYS) -> int:
    """Delete dated folders older than `keep_days`; returns how many files went."""
    base = f"{storage.url}/storage/v1/object"
    r = requests.post(f"{base}/list/{storage.bucket}", headers=storage.headers, json={"prefix": "", "limit": 1000}, timeout=30)
    r.raise_for_status()
    cutoff = (today - timedelta(days=keep_days)).isoformat()
    removed = 0
    for folder in sorted(x["name"] for x in r.json() if _DAY_RE.match(x.get("name") or "") and x["name"] < cutoff):
        r = requests.post(f"{base}/list/{storage.bucket}", headers=storage.headers, json={"prefix": f"{folder}/", "limit": 100}, timeout=30)
        r.raise_for_status()
        paths = [f"{folder}/{x['name']}" for x in r.json()]
        if paths:
            requests.delete(f"{base}/{storage.bucket}", headers=storage.headers, json={"prefixes": paths}, timeout=30).raise_for_status()
            removed += len(paths)
    return removed


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--date", type=date.fromisoformat, help="day to export (default: today, Eastern time)")
    p.add_argument("--dir", type=Path, default=Path("out/instagram"), help="where generate wrote its dated folders")
    a = p.parse_args(argv)

    data.load_dotenv()
    today = datetime.now(ET).date()
    day = a.date or today
    folder = a.dir / day.isoformat()
    if not (folder / "post.json").exists():
        # generate skips a day with no data or stale data; the page then keeps showing the last post, with its date
        print(f"::warning::instagram: nothing to export for {day.isoformat()}: {folder / 'post.json'} does not exist", flush=True)
        return 0
    url, key = os.environ.get("SUPABASE_URL", "").strip(), os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    try:
        if not url or not key:
            raise PostError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set")
        manifest, images = load_post(folder)
        storage = Storage(url, key)
        storage.ensure_bucket()
        for f in images:
            storage.upload(f"{manifest['date']}/{f.name}", f.read_bytes(), "image/jpeg")
        latest = {"date": manifest["date"], "images": [f"{manifest['date']}/{f.name}" for f in images],
                  "caption": manifest["caption"], "pick": (manifest.get("pick") or {}).get("title"),
                  "generated_at": datetime.now(ET).isoformat(timespec="seconds")}
        # written last, so the page never points at images that are not there yet
        storage.upload(LATEST, json.dumps(latest, ensure_ascii=False).encode(), "application/json")
    except (PostError, requests.RequestException) as e:
        print(f"::error::instagram: not exported: {e}", flush=True)
        return 1
    try:
        removed = prune(storage, today)
        if removed:
            log.info("instagram: removed %d file(s) older than %d days", removed, KEEP_DAYS)
    except (requests.RequestException, ValueError, KeyError, TypeError) as e:
        log.warning("instagram: old folders were not cleaned up: %s", e)
    print(f"::notice::instagram: {len(images)} image(s) for {manifest['date']} are on the site's /instagram page", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

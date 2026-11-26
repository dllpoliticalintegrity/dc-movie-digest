"""Send a day's 9:16 images to the TikTok app's inbox as a photo-post draft.

    python -m scripts.tiktok.draft --dry-run            # what would be sent; changes nothing
    python -m scripts.tiktok.draft                      # today's set from out/instagram/<today>/tiktok/
    python -m scripts.tiktok.draft --set weekend        # or tomorrow / week
    python -m scripts.tiktok.draft --date 2026-11-27 --force

TikTok then notifies the account; the post is finished and published in the
app (music, privacy, Post). Nothing is ever published from here.

TikTok fetches the photos itself, from damovies.org/media/… (the Worker serves
them from the storage bucket), so the day's images must have been exported
first (python -m scripts.instagram.export). A day is sent once: a marker in
the private `tiktok` bucket stops a second draft unless --force.

Needs TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET (the TikTok app), a login
made with `python -m scripts.tiktok.connect`, and SUPABASE_URL with
SUPABASE_SERVICE_ROLE_KEY for the private store.
"""
from __future__ import annotations
import argparse
import json
import logging
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import requests
import yaml
from scripts.instagram import data
from scripts.newsletter.build import ET
from scripts.shared.theaters import ROOT
from scripts.tiktok import client
from scripts.tiktok.client import PrivateStore, TikTokError

log = logging.getLogger(__name__)
SETS = ("today", "tomorrow", "weekend", "week")


def media_base() -> str:
    base = os.environ.get("TIKTOK_MEDIA_BASE", "").strip()
    if not base:
        site = (yaml.safe_load((ROOT / "site.yaml").read_text()) or {}).get("url") or "https://damovies.org"
        base = f"{site.rstrip('/')}/media"
    return base.rstrip("/")


def pick_set(base_dir: Path, day: date, which: str) -> dict[str, Any] | None:
    """The chosen set's 9:16 images (paths under base_dir) and caption, or None when it was not generated."""
    folder = base_dir / (day + timedelta(days=1 if which == "tomorrow" else 0)).isoformat()
    f = folder / "post.json"
    if not f.exists():
        return None
    manifest = json.loads(f.read_text())
    src = manifest if which in ("today", "tomorrow") else (manifest.get(which) or {})
    names, caption = src.get("tiktok") or [], (src.get("caption") or "").strip()
    if not names or not caption:
        return None
    files = [folder / n for n in names]
    for p in files:
        if not p.exists() or p.read_bytes()[:3] != b"\xff\xd8\xff":
            raise TikTokError(f"{p} is missing or not a JPEG")
    return {"date": folder.name, "paths": [p.relative_to(base_dir).as_posix() for p in files], "caption": caption}


def check_urls(urls: list[str]) -> list[str]:
    """The URLs TikTok could not fetch as a JPEG (it refuses redirects too)."""
    bad = []
    for u in urls:
        try:
            r = requests.head(u, timeout=30, allow_redirects=False)
            ok = r.status_code == 200 and r.headers.get("content-type", "").startswith("image/jpeg")
        except requests.RequestException:
            ok = False
        if not ok:
            bad.append(u)
    return bad


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--date", type=date.fromisoformat, help="the day (default: today, Eastern time)")
    p.add_argument("--set", dest="which", choices=SETS, default="today", help="which set to send (default: today)")
    p.add_argument("--dir", type=Path, default=Path("out/instagram"), help="where generate wrote its dated folders")
    p.add_argument("--dry-run", action="store_true", help="print what would be sent; change nothing")
    p.add_argument("--force", action="store_true", help="send again even if this set was already sent")
    a = p.parse_args(argv)

    data.load_dotenv()
    env = {k: os.environ.get(k, "").strip() for k in ("TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY")}
    day = a.date or datetime.now(ET).date()
    try:
        chosen = pick_set(a.dir, day, a.which)
    except TikTokError as e:
        print(f"::error::tiktok: not sent: {e}", flush=True)
        return 1
    if not chosen:
        print(f"::warning::tiktok: nothing to send: no 9:16 images for the {a.which} set of {day.isoformat()} in {a.dir}", flush=True)
        return 0
    urls = [f"{media_base()}/{path}" for path in chosen["paths"]]
    title = chosen["caption"].splitlines()[0]
    marker = f"drafts/{chosen['date']}-{a.which}.json"

    if a.dry_run:
        print(f"DRY RUN: nothing is sent to TikTok.\n\nDraft for the {a.which} set of {chosen['date']}: {len(urls)} photo(s)")
        for u in urls:
            print(f"  {u}")
        bad = check_urls(urls)
        print("\nPhoto URLs: " + (f"{len(bad)} not reachable as JPEG yet (export and deploy first): {', '.join(bad)}" if bad else "all reachable"))
        print(f"\nTitle ({len(title)}/{client.TITLE_MAX}): {client.utf16_cut(title, client.TITLE_MAX)}")
        print(f"Description ({len(chosen['caption'])}/{client.DESCRIPTION_MAX} characters):\n" + "-" * 40 + f"\n{chosen['caption']}\n" + "-" * 40)
        missing = [k for k, v in env.items() if not v]
        print("\nCredentials: " + (f"missing {', '.join(missing)}" if missing else "all set"))
        return 0

    if not env["TIKTOK_CLIENT_KEY"] or not env["TIKTOK_CLIENT_SECRET"]:
        print("::notice::tiktok: TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET are not set, so no draft was sent (README → TikTok)", flush=True)
        return 0
    try:
        if not env["SUPABASE_URL"] or not env["SUPABASE_SERVICE_ROLE_KEY"]:
            raise TikTokError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (the login is kept in Supabase Storage)")
        store = PrivateStore(env["SUPABASE_URL"], env["SUPABASE_SERVICE_ROLE_KEY"])
        store.ensure_bucket()
        done = store.read(marker)
        if done and not a.force:
            print(f"::notice::tiktok: the {a.which} set of {chosen['date']} was already sent ({done.get('sent_at')}); --force sends it again", flush=True)
            return 0
        login = store.read(client.TOKEN)
        if not login or not login.get("refresh_token"):
            raise TikTokError("no TikTok login is stored; run the tiktok-connect workflow (README → TikTok)")
        bad = check_urls(urls)
        if bad:
            raise TikTokError(f"TikTok could not fetch {len(bad)} photo(s), e.g. {bad[0]}: export the images and deploy the site first")

        tokens = client.refresh(env["TIKTOK_CLIENT_KEY"], env["TIKTOK_CLIENT_SECRET"], login["refresh_token"])
        store.write(client.TOKEN, client.stored_login(tokens))    # the old refresh token stopped working just now
        publish_id = client.send_photo_draft(tokens["access_token"], urls, title, chosen["caption"])
        status = client.wait_for_inbox(tokens["access_token"], publish_id)
        store.write(marker, {"publish_id": publish_id, "status": status, "photos": urls,
                             "sent_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    except (TikTokError, requests.RequestException) as e:
        print(f"::error::tiktok: not sent: {e}", flush=True)
        return 1
    if status in ("SEND_TO_USER_INBOX", "PUBLISH_COMPLETE"):
        print(f"::notice::tiktok: {len(urls)} photo(s) for {chosen['date']} ({a.which}) are in the TikTok inbox as a draft", flush=True)
    else:
        print(f"::warning::tiktok: TikTok was still at {status} after {client.POLL_LIMIT}s; the draft should arrive shortly (publish_id {publish_id})", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Connect the TikTok account, once: the login the daily draft uses.

    python -m scripts.tiktok.connect             # prints the TikTok login link
    python -m scripts.tiktok.connect CODE        # after logging in: keeps the login

Open the link, log in to TikTok as the Da MoVies account and allow access.
TikTok sends you to damovies.org/tiktok/callback, which shows a code; pass it
here (or to the tiktok-connect workflow) within a few minutes. The login is
kept in the private `tiktok` Storage bucket; nothing is printed that could
post to the account.
"""
from __future__ import annotations
import argparse
import os
import secrets
import requests
import yaml
from scripts.instagram import data
from scripts.shared.theaters import ROOT
from scripts.tiktok import client
from scripts.tiktok.client import PrivateStore, TikTokError


def redirect_uri() -> str:
    uri = os.environ.get("TIKTOK_REDIRECT_URI", "").strip()
    if uri:
        return uri
    site = (yaml.safe_load((ROOT / "site.yaml").read_text()) or {}).get("url") or "https://damovies.org"
    return f"{site.rstrip('/')}/tiktok/callback"


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("code", nargs="?", help="the code damovies.org/tiktok/callback showed")
    a = p.parse_args(argv)
    data.load_dotenv()
    key, secret = os.environ.get("TIKTOK_CLIENT_KEY", "").strip(), os.environ.get("TIKTOK_CLIENT_SECRET", "").strip()
    if not key:
        print("::error::tiktok: TIKTOK_CLIENT_KEY is not set (README → TikTok)")
        return 1
    if not a.code:
        print("Open this link, log in as the Da MoVies TikTok account and allow access:\n")
        print(client.authorize_url(key, redirect_uri(), secrets.token_urlsafe(16)))
        print(f"\nTikTok then opens {redirect_uri()}, which shows a code. Run this again with it.")
        return 0
    url, service = os.environ.get("SUPABASE_URL", "").strip(), os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    try:
        if not secret or not url or not service:
            raise TikTokError("TIKTOK_CLIENT_SECRET, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set")
        tokens = client.exchange_code(key, secret, a.code.strip(), redirect_uri())
        scopes = set((tokens.get("scope") or "").split(","))
        if "video.upload" not in scopes:
            raise TikTokError(f"the login does not allow drafts (scopes: {tokens.get('scope')}); log in again and allow access")
        store = PrivateStore(url, service)
        store.ensure_bucket()
        store.write(client.TOKEN, client.stored_login(tokens))
    except (TikTokError, requests.RequestException) as e:
        print(f"::error::tiktok: not connected: {e}")
        return 1
    days = int(tokens.get("refresh_expires_in") or 0) // 86400
    print(f"::notice::tiktok: connected (scopes {tokens.get('scope')}); the login stays valid {days} days and renews with every draft")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

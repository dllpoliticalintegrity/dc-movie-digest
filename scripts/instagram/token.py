"""Renew the long-lived Instagram token, which otherwise expires after 60 days.

    python -m scripts.instagram.token            # prints how long the renewed token lasts
    python -m scripts.instagram.token --print    # also prints the token, to store as the secret

A token can be renewed once it is a day old and before it expires. The
instagram-token workflow runs this weekly and stores the result.
"""
from __future__ import annotations
import argparse
import os
import requests
from scripts.instagram import data

URL = "https://graph.instagram.com/refresh_access_token"


def refresh(token: str) -> dict:
    r = requests.get(URL, params={"grant_type": "ig_refresh_token", "access_token": token}, timeout=60)
    body = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    if not r.ok or "access_token" not in body:
        raise RuntimeError(f"Instagram answered HTTP {r.status_code}: {(body.get('error') or {}).get('message') or r.text[:300]}")
    return body


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--print", dest="show", action="store_true", help="print the renewed token on the last line")
    a = p.parse_args(argv)
    data.load_dotenv()
    token = os.environ.get("INSTAGRAM_ACCESS_TOKEN", "").strip()
    if not token:
        print("::error::instagram: INSTAGRAM_ACCESS_TOKEN is not set")
        return 1
    try:
        body = refresh(token)
    except (RuntimeError, requests.RequestException) as e:
        print(f"::error::instagram: the token was not renewed: {e}")
        return 1
    print(f"instagram: token renewed, valid for {int(body.get('expires_in', 0)) // 86400} days")
    if a.show:
        print(body["access_token"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

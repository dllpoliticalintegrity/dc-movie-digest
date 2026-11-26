"""TikTok's Content Posting API, as far as a photo draft needs it, and a private place for the login.

TikTok's refresh token changes every time it is used (the old one stops
working at once), so the newest one is kept in a private Supabase Storage
bucket, `tiktok`, which only the service role key can read. GitHub secrets
cannot be rewritten from a workflow run without a second token, and this
needs none.
"""
from __future__ import annotations
import json
import time
from datetime import datetime, timezone
from typing import Any, Callable
from urllib.parse import urlencode
import requests

API = "https://open.tiktokapis.com/v2"
AUTHORIZE = "https://www.tiktok.com/v2/auth/authorize/"
SCOPES = "user.info.basic,video.upload"     # video.upload: send to the inbox as a draft, never publish
BUCKET = "tiktok"
TOKEN = "token.json"
TITLE_MAX = 90         # post_info.title, in UTF-16 units
DESCRIPTION_MAX = 4000
MAX_PHOTOS = 35
POLL_SECONDS = 5
POLL_LIMIT = 180


class TikTokError(RuntimeError):
    pass


def utf16_cut(text: str, limit: int) -> str:
    """`text` cut to at most `limit` UTF-16 units (how TikTok counts), on a character boundary."""
    out, used = [], 0
    for ch in text:
        size = 2 if ord(ch) > 0xFFFF else 1
        if used + size > limit:
            break
        out.append(ch)
        used += size
    return "".join(out)


# ---- the private store ---------------------------------------------------------

class PrivateStore:
    """JSON files in a private Supabase Storage bucket."""

    def __init__(self, url: str, service_key: str, bucket: str = BUCKET):
        self.url, self.bucket = url.rstrip("/"), bucket
        self.headers = {"apikey": service_key, "Authorization": f"Bearer {service_key}"}

    def ensure_bucket(self) -> None:
        r = requests.get(f"{self.url}/storage/v1/bucket/{self.bucket}", headers=self.headers, timeout=30)
        if r.ok:
            if r.json().get("public"):
                raise TikTokError(f"the Storage bucket {self.bucket!r} is public; make it private before a TikTok login is kept in it")
            return
        r = requests.post(f"{self.url}/storage/v1/bucket", headers=self.headers, timeout=30,
                          json={"id": self.bucket, "name": self.bucket, "public": False})
        if not r.ok:
            raise TikTokError(f"could not create the private Storage bucket {self.bucket!r}: HTTP {r.status_code} {r.text[:200]}")

    def read(self, path: str) -> dict[str, Any] | None:
        r = requests.get(f"{self.url}/storage/v1/object/authenticated/{self.bucket}/{path}", headers=self.headers, timeout=30)
        if r.status_code in (400, 404):
            return None
        if not r.ok:
            raise TikTokError(f"could not read {path} from Storage: HTTP {r.status_code} {r.text[:200]}")
        return r.json()

    def write(self, path: str, data: dict[str, Any]) -> None:
        r = requests.post(f"{self.url}/storage/v1/object/{self.bucket}/{path}", data=json.dumps(data).encode(), timeout=30,
                          headers={**self.headers, "Content-Type": "application/json", "x-upsert": "true"})
        if not r.ok:
            raise TikTokError(f"could not write {path} to Storage: HTTP {r.status_code} {r.text[:200]}")


# ---- OAuth ---------------------------------------------------------------------------

def authorize_url(client_key: str, redirect_uri: str, state: str) -> str:
    q = urlencode({"client_key": client_key, "scope": SCOPES, "response_type": "code", "redirect_uri": redirect_uri, "state": state})
    return f"{AUTHORIZE}?{q}"


def _token_call(form: dict[str, str]) -> dict[str, Any]:
    r = requests.post(f"{API}/oauth/token/", data=form, timeout=30,
                      headers={"Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache"})
    try:
        body = r.json()
    except ValueError:
        body = {}
    if not r.ok or "access_token" not in body:
        why = body.get("error_description") or body.get("error") or r.text[:300]
        raise TikTokError(f"TikTok refused the token request (HTTP {r.status_code}): {why}")
    return body


def exchange_code(client_key: str, client_secret: str, code: str, redirect_uri: str) -> dict[str, Any]:
    return _token_call({"client_key": client_key, "client_secret": client_secret, "code": code,
                        "grant_type": "authorization_code", "redirect_uri": redirect_uri})


def refresh(client_key: str, client_secret: str, refresh_token: str) -> dict[str, Any]:
    return _token_call({"client_key": client_key, "client_secret": client_secret,
                        "grant_type": "refresh_token", "refresh_token": refresh_token})


def stored_login(tokens: dict[str, Any]) -> dict[str, Any]:
    """What is kept of a token response: never the short-lived access token."""
    now = datetime.now(timezone.utc)
    return {"refresh_token": tokens["refresh_token"], "open_id": tokens.get("open_id"), "scope": tokens.get("scope"),
            "refresh_expires_in": tokens.get("refresh_expires_in"), "saved_at": now.isoformat(timespec="seconds")}


# ---- posting ------------------------------------------------------------------------

def _api(path: str, access_token: str, body: dict[str, Any]) -> dict[str, Any]:
    r = requests.post(f"{API}/{path}", json=body, timeout=60,
                      headers={"Authorization": f"Bearer {access_token}", "Content-Type": "application/json; charset=UTF-8"})
    try:
        payload = r.json()
    except ValueError:
        payload = {}
    err = payload.get("error") or {}
    if not r.ok or err.get("code", "ok") != "ok":
        raise TikTokError(f"TikTok answered HTTP {r.status_code} on {path}: {err.get('code')} {err.get('message') or r.text[:300]} "
                          f"(log_id {err.get('log_id')})")
    return payload.get("data") or {}


def send_photo_draft(access_token: str, photo_urls: list[str], title: str, description: str) -> str:
    """Send the photos to the account's TikTok inbox as a draft; returns the publish_id."""
    if not 1 <= len(photo_urls) <= MAX_PHOTOS:
        raise TikTokError(f"{len(photo_urls)} photos; a TikTok photo post takes 1 to {MAX_PHOTOS}")
    data = _api("post/publish/content/init/", access_token, {
        "media_type": "PHOTO",
        "post_mode": "MEDIA_UPLOAD",
        "post_info": {"title": utf16_cut(title, TITLE_MAX), "description": utf16_cut(description, DESCRIPTION_MAX)},
        "source_info": {"source": "PULL_FROM_URL", "photo_images": photo_urls, "photo_cover_index": 0},
    })
    publish_id = data.get("publish_id")
    if not publish_id:
        raise TikTokError("TikTok accepted the draft but returned no publish_id")
    return publish_id


def wait_for_inbox(access_token: str, publish_id: str, sleep: Callable[[float], None] = time.sleep) -> str:
    """Poll until TikTok has fetched the photos and put the draft in the inbox; returns the last status."""
    waited = 0
    while True:
        data = _api("post/publish/status/fetch/", access_token, {"publish_id": publish_id})
        status = data.get("status")
        if status in ("SEND_TO_USER_INBOX", "PUBLISH_COMPLETE"):
            return status
        if status == "FAILED":
            raise TikTokError(f"TikTok could not make the draft: {data.get('fail_reason') or 'no reason given'}")
        if waited >= POLL_LIMIT:
            return status or "UNKNOWN"
        sleep(POLL_SECONDS)
        waited += POLL_SECONDS

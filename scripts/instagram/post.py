"""Publish a generated post to Instagram (a carousel, or one image).

    python -m scripts.instagram.post --dry-run      # say what would happen; change nothing
    python -m scripts.instagram.post                # today's folder under out/instagram
    python -m scripts.instagram.post --date 2026-11-27 --force

Uses the Instagram API with Instagram Login (graph.instagram.com), which needs
a professional Instagram account and no Facebook Page. Instagram fetches each
image itself from a public URL, so the JPEGs are first uploaded to a public
Supabase Storage bucket. A small marker file in that bucket records that the
day was posted, so a second run does not post it twice.

Environment (GitHub secrets in the workflow, .env locally; never committed):
    INSTAGRAM_ACCESS_TOKEN      long-lived token with instagram_business_content_publish
    INSTAGRAM_USER_ID           optional; looked up from the token when unset
    SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   to upload the images
"""
from __future__ import annotations
import argparse
import json
import logging
import os
import time
from datetime import date, datetime
from pathlib import Path
from typing import Any, Callable
import requests
from scripts.instagram import data
from scripts.newsletter.build import ET

log = logging.getLogger(__name__)
GRAPH = "https://graph.instagram.com"
API_VERSION = "v27.0"
BUCKET = "instagram"
MARKER = "posted.json"
MAX_IMAGES = 10
MAX_CAPTION = 2200
POLL_SECONDS = 5
POLL_LIMIT = 300      # Meta: a container is ready, or failed, within about five minutes
UPLOAD_TRIES = 4      # Storage sits behind Cloudflare, which now and then answers 5xx (often 520) for a moment
UPLOAD_WAIT = 5       # seconds before the 2nd try, doubling after that: 5, 10, 20


class PostError(RuntimeError):
    pass


def load_post(folder: Path) -> tuple[dict[str, Any], list[Path]]:
    """post.json and its image files, checked against what Instagram accepts."""
    manifest_file = folder / "post.json"
    if not manifest_file.exists():
        raise PostError(f"{manifest_file} not found; run python -m scripts.instagram.generate first")
    manifest = json.loads(manifest_file.read_text())
    images = [folder / name for name in manifest.get("images") or []]
    if not images:
        raise PostError(f"{manifest_file} lists no images")
    if len(images) > MAX_IMAGES:
        raise PostError(f"{len(images)} images; a carousel holds at most {MAX_IMAGES}")
    for f in images:
        if not f.exists():
            raise PostError(f"{f} is missing")
        if f.read_bytes()[:3] != b"\xff\xd8\xff":
            raise PostError(f"{f} is not a JPEG, the only image format Instagram accepts")
    if not (manifest.get("caption") or "").strip():
        raise PostError("the caption is empty")
    if len(manifest["caption"]) > MAX_CAPTION:
        raise PostError(f"the caption is {len(manifest['caption'])} characters; the limit is {MAX_CAPTION}")
    return manifest, images


# ---- Supabase Storage: where Instagram fetches the images from ---------------

class Storage:
    def __init__(self, url: str, service_key: str, bucket: str = BUCKET,
                 sleep: Callable[[float], None] = time.sleep):
        self.url, self.bucket = url.rstrip("/"), bucket
        self.headers = {"apikey": service_key, "Authorization": f"Bearer {service_key}"}
        self.sleep = sleep

    def public_url(self, path: str) -> str:
        return f"{self.url}/storage/v1/object/public/{self.bucket}/{path}"

    def ensure_bucket(self) -> None:
        r = requests.get(f"{self.url}/storage/v1/bucket/{self.bucket}", headers=self.headers, timeout=30)
        if r.ok:
            if not r.json().get("public"):
                raise PostError(f"the Supabase Storage bucket {self.bucket!r} exists but is not public; Instagram could not fetch the images")
            return
        r = requests.post(f"{self.url}/storage/v1/bucket", headers=self.headers, timeout=30,
                          json={"id": self.bucket, "name": self.bucket, "public": True})
        if not r.ok:
            raise PostError(f"could not create the Storage bucket {self.bucket!r}: HTTP {r.status_code} {r.text[:200]}")
        log.info("instagram: created the public Storage bucket %r", self.bucket)

    def upload(self, path: str, body: bytes, content_type: str) -> str:
        """Upload one file, trying again after a server error or a dropped connection (x-upsert makes a repeat safe)."""
        for attempt in range(1, UPLOAD_TRIES + 1):
            try:
                r = requests.post(f"{self.url}/storage/v1/object/{self.bucket}/{path}", data=body, timeout=60,
                                  headers={**self.headers, "Content-Type": content_type, "x-upsert": "true"})
            except (requests.ConnectionError, requests.Timeout) as e:
                if attempt == UPLOAD_TRIES:
                    raise PostError(f"upload of {path} failed after {attempt} tries: {e}") from e
                problem = type(e).__name__
            else:
                if r.ok:
                    return self.public_url(path)
                if r.status_code < 500 or attempt == UPLOAD_TRIES:
                    tries = f" after {attempt} tries" if attempt > 1 else ""
                    raise PostError(f"upload of {path} failed{tries}: HTTP {r.status_code} {r.text[:200]}")
                problem = f"HTTP {r.status_code}"
            wait = UPLOAD_WAIT * 2 ** (attempt - 1)
            log.warning("instagram: upload of %s got %s; trying again in %ds", path, problem, wait)
            self.sleep(wait)
        raise AssertionError("unreachable")

    def read_json(self, path: str) -> dict[str, Any] | None:
        r = requests.get(self.public_url(path), timeout=30)
        return r.json() if r.ok else None


# ---- Instagram ---------------------------------------------------------------

class Instagram:
    def __init__(self, token: str, user_id: str | None = None, version: str = API_VERSION,
                 sleep: Callable[[float], None] = time.sleep):
        self.base = f"{GRAPH}/{version}"
        self.headers = {"Authorization": f"Bearer {token}"}
        self.user_id = user_id
        self.sleep = sleep

    def _call(self, method: str, path: str, **params: Any) -> dict[str, Any]:
        kw = {"params": params} if method == "GET" else {"data": params}
        r = requests.request(method, f"{self.base}/{path}", headers=self.headers, timeout=60, **kw)
        try:
            body = r.json()
        except ValueError:
            body = {}
        if not r.ok or "error" in body:
            err = body.get("error") or {}
            raise PostError(f"Instagram answered HTTP {r.status_code} on {path}: {err.get('message') or r.text[:300]}")
        return body

    def account(self) -> dict[str, Any]:
        me = self._call("GET", "me", fields="user_id,username")
        self.user_id = self.user_id or str(me.get("user_id") or me.get("id"))
        return me

    def _wait(self, container: str) -> None:
        """Until Instagram has fetched and processed the container."""
        waited = 0
        while True:
            status = self._call("GET", container, fields="status_code").get("status_code")
            if status == "FINISHED":
                return
            if status in ("ERROR", "EXPIRED"):
                raise PostError(f"container {container} ended as {status}")
            if waited >= POLL_LIMIT:
                raise PostError(f"container {container} was still {status} after {POLL_LIMIT} seconds")
            self.sleep(POLL_SECONDS)
            waited += POLL_SECONDS

    def publish(self, image_urls: list[str], caption: str) -> dict[str, Any]:
        """One image, or a carousel of several; returns the new media's id and permalink."""
        if not self.user_id:
            self.account()
        media = f"{self.user_id}/media"
        if len(image_urls) == 1:
            container = self._call("POST", media, image_url=image_urls[0], caption=caption)["id"]
        else:
            children = [self._call("POST", media, image_url=u, is_carousel_item="true")["id"] for u in image_urls]
            for c in children:
                self._wait(c)
            container = self._call("POST", media, media_type="CAROUSEL", children=",".join(children), caption=caption)["id"]
        self._wait(container)
        media_id = self._call("POST", f"{self.user_id}/media_publish", creation_id=container)["id"]
        try:
            permalink = self._call("GET", media_id, fields="permalink").get("permalink")
        except PostError:
            permalink = None
        return {"id": media_id, "permalink": permalink}


# ---- the command ---------------------------------------------------------------

def dry_run(manifest: dict[str, Any], images: list[Path], env: dict[str, str]) -> None:
    kind = "carousel" if len(images) > 1 else "single image"
    print(f"DRY RUN: nothing is uploaded or posted.\n\nPost for {manifest['date']}: {kind}, {len(images)} image(s)")
    for f in images:
        print(f"  {f}  ({f.stat().st_size // 1024} KB)")
    base = env.get("SUPABASE_URL", "").rstrip("/") or "<SUPABASE_URL>"
    print(f"\nWould upload to the public Storage bucket {BUCKET!r}:")
    for f in images:
        print(f"  {base}/storage/v1/object/public/{BUCKET}/{manifest['date']}/{f.name}")
    print(f"\nWould then create {len(images)} image container(s)" + (", a carousel container," if len(images) > 1 else "")
          + f" and publish through {GRAPH}/{API_VERSION}.")
    print(f"\nCaption ({len(manifest['caption'])} of {MAX_CAPTION} characters):\n" + "-" * 40 + f"\n{manifest['caption']}\n" + "-" * 40)
    missing = [k for k in ("INSTAGRAM_ACCESS_TOKEN", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY") if not env.get(k)]
    print("\nCredentials: " + (f"missing {', '.join(missing)}; a real run would stop here" if missing else "all set"))
    if env.get("INSTAGRAM_ACCESS_TOKEN"):
        try:   # a read-only call: which account does the token belong to?
            me = Instagram(env["INSTAGRAM_ACCESS_TOKEN"], env.get("INSTAGRAM_USER_ID") or None).account()
            print(f"Token is valid for @{me.get('username')}")
        except (PostError, requests.RequestException) as e:
            print(f"::warning::instagram: the access token did not work: {e}")


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--date", type=date.fromisoformat, help="day to post (default: today, Eastern time)")
    p.add_argument("--dir", type=Path, default=Path("out/instagram"), help="where generate wrote its dated folders")
    p.add_argument("--dry-run", action="store_true", help="print what would be uploaded and posted; change nothing")
    p.add_argument("--force", action="store_true", help="post even if this day is already marked as posted")
    a = p.parse_args(argv)

    data.load_dotenv()
    env = {k: os.environ.get(k, "").strip() for k in ("INSTAGRAM_ACCESS_TOKEN", "INSTAGRAM_USER_ID", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY")}
    day = a.date or datetime.now(ET).date()
    folder = a.dir / day.isoformat()
    if not (folder / "post.json").exists():
        # generate skips a day with no data or stale data; then there is nothing to post either
        print(f"::warning::instagram: nothing to post for {day.isoformat()}: {folder / 'post.json'} does not exist", flush=True)
        return 0
    try:
        manifest, images = load_post(folder)
        if manifest.get("date") != day.isoformat():
            raise PostError(f"{folder / 'post.json'} is for {manifest.get('date')}, not {day.isoformat()}")
        if a.dry_run:
            dry_run(manifest, images, env)
            return 0
        missing = [k for k in ("INSTAGRAM_ACCESS_TOKEN", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY") if not env[k]]
        if missing:
            raise PostError(f"missing {', '.join(missing)}")

        storage = Storage(env["SUPABASE_URL"], env["SUPABASE_SERVICE_ROLE_KEY"])
        marker = f"{manifest['date']}/{MARKER}"
        done = storage.read_json(marker)
        if done and not a.force:
            print(f"::warning::instagram: {manifest['date']} was already posted ({done.get('permalink') or done.get('id')}); use --force to post again", flush=True)
            return 0
        storage.ensure_bucket()
        urls = [storage.upload(f"{manifest['date']}/{f.name}", f.read_bytes(), "image/jpeg") for f in images]
        result = Instagram(env["INSTAGRAM_ACCESS_TOKEN"], env["INSTAGRAM_USER_ID"] or None).publish(urls, manifest["caption"])
        storage.upload(marker, json.dumps({**result, "posted_at": datetime.now(ET).isoformat()}).encode(), "application/json")
    except (PostError, requests.RequestException) as e:
        print(f"::error::instagram: not posted: {e}", flush=True)
        return 1
    print(f"::notice::instagram: posted {len(images)} image(s) for {manifest['date']}: {result.get('permalink') or result['id']}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

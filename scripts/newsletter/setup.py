"""Push the newsletter's design and settings to Buttondown (design as code).

    python -m scripts.newsletter.setup            # apply scripts/newsletter/design/* and site.yaml
    python -m scripts.newsletter.setup --dry-run  # print what would be sent

Settings are sent in groups so that one Buttondown refuses (custom email CSS
is a paid feature) is reported without blocking the rest. Needs
BUTTONDOWN_API_KEY. Re-running is safe: every field is set, not appended.
"""
from __future__ import annotations
import argparse
import json
import logging
import os
from pathlib import Path
from typing import Any
import requests
import yaml
from scripts.shared.theaters import ROOT

log = logging.getLogger(__name__)
API = "https://api.buttondown.com/v1"
DESIGN = Path(__file__).resolve().parent / "design"
BRAND = ROOT.parent / "public" / "newsletter"   # wordmark.png, icon.png (also served by the site)


def site_settings() -> dict[str, Any]:
    return yaml.safe_load((ROOT / "site.yaml").read_text()) or {}


def upload_images(api_key: str) -> dict[str, str]:
    """Put wordmark.png and icon.png in Buttondown's own image storage (once) and return their URLs.

    Buttondown fetches remote images through a proxy that the site's edge
    refuses, so the brand images are hosted by Buttondown itself.
    """
    headers = {"Authorization": f"Token {api_key}"}
    r = requests.get(f"{API}/images", headers=headers, timeout=30)
    r.raise_for_status()
    existing = {((i.get("metadata") or {}).get("name") or ""): i.get("image") for i in (r.json() or {}).get("results") or []}
    out: dict[str, str] = {}
    for name in ("wordmark", "icon"):
        if existing.get(name):
            out[name] = existing[name]
            continue
        path = BRAND / f"{name}.png"
        with path.open("rb") as fh:
            r = requests.post(f"{API}/images", headers=headers, files={"image": (path.name, fh, "image/png")},
                              data={"metadata": json.dumps({"name": name})}, timeout=60)
        r.raise_for_status()
        out[name] = (r.json() or {}).get("image") or ""
        log.info("buttondown: uploaded %s → %s", path.name, out[name])
    return out


def setting_groups(settings: dict[str, Any], images: dict[str, str] | None = None) -> dict[str, dict[str, Any]]:
    """The payloads to PATCH, keyed by a name used in the run's output.

    `images` are the Buttondown-hosted brand image URLs; without them the
    site's own copies are referenced (fine for a dry run).
    """
    site = (settings.get("url") or "https://damovies.org").rstrip("/")
    name = settings.get("name") or "Da MoVies"
    images = images or {}
    wordmark = images.get("wordmark") or f"{site}/newsletter/wordmark.png"
    icon = images.get("icon") or f"{site}/newsletter/icon.png"
    return {
        "identity": {
            "name": name,
            "description": "Re-releases, repertory screenings and special showings around DC, day by day. Every week.",
            "from_name": name,
            "timezone": "America/New_York",
            "tint_color": "#c1121f",
            "icon": icon,
            "icon_alt_text": f"{name} marquee icon",
            "image": wordmark,
            # shown inside the site's signup frame right after the form is submitted
            "subscription_redirect_url": f"{site}/newsletter/thanks",
            "subscription_confirmation_redirect_url": f"{site}/newsletter?status=confirmed",
        },
        "templates": {
            "template": "classic",
            "archive_theme": "classic",
        },
        # Buttondown's firewall scored every real signup from the site's Worker as
        # spam (21 of 21 in the first two days, all with the visitor's own IP
        # attached), and its bypass header allows five requests an hour. Off:
        # the Worker rate-limits and honeypots /api/subscribe, and double opt-in
        # still applies. Turn it back on from Buttondown → Settings → Firewall
        # ("Accept and mark as blocked" lets you review instead of refuse).
        "firewall": {"auditing_mode": "disabled"},
        "header_footer": {
            "header": (DESIGN / "header.html").read_text().strip().replace("{{WORDMARK_URL}}", wordmark),
            "footer": (DESIGN / "footer.html").read_text().strip(),
        },
        "confirmation_email": {
            "custom_subscription_confirmation_email_subject": f"Confirm your {name} subscription",
            "custom_subscription_confirmation_email_text": (DESIGN / "confirmation.md").read_text().strip(),
        },
        "email_css": {"css": (DESIGN / "email.css").read_text()},
        "web_css": {"web_css": (DESIGN / "web.css").read_text()},
    }


def find_newsletter(api_key: str, username: str | None) -> dict[str, Any]:
    r = requests.get(f"{API}/newsletters", headers={"Authorization": f"Token {api_key}"}, timeout=30)
    r.raise_for_status()
    results = (r.json() or {}).get("results") or []
    if not results:
        raise RuntimeError("Buttondown returned no newsletters for this API key")
    if username:
        for n in results:
            if n.get("username") == username:
                return n
        log.warning("no newsletter with username %r; using %r", username, results[0].get("username"))
    return results[0]


def apply(api_key: str, newsletter_id: str, groups: dict[str, dict[str, Any]]) -> dict[str, str]:
    """PATCH each group; returns {group: 'ok' | 'refused: <reason>'}."""
    out: dict[str, str] = {}
    for group, payload in groups.items():
        r = requests.patch(f"{API}/newsletters/{newsletter_id}", json=payload,
                           headers={"Authorization": f"Token {api_key}", "Content-Type": "application/json"}, timeout=60)
        if r.ok:
            out[group] = "ok"
            log.info("buttondown: %s applied", group)
        else:
            out[group] = f"refused: HTTP {r.status_code} {r.text[:200]}"
            log.warning("buttondown: %s %s", group, out[group])
    return out


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args(argv)
    settings = site_settings()
    if a.dry_run:
        groups = setting_groups(settings)
        print(json.dumps({g: {k: (v[:80] + "…" if isinstance(v, str) and len(v) > 80 else v) for k, v in payload.items()}
                          for g, payload in groups.items()}, indent=2))
        return 0
    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if not api_key:
        print("::error::BUTTONDOWN_API_KEY is not set", flush=True)
        return 1
    username = ((settings.get("newsletter") or {}).get("username") or "").strip() or None
    newsletter = find_newsletter(api_key, username)
    groups = setting_groups(settings, upload_images(api_key))
    results = apply(api_key, newsletter["id"], groups)
    for group, status in results.items():
        level = "notice" if status == "ok" else "warning"
        print(f"::{level}::buttondown {group}: {status}", flush=True)
    print(f"::notice::newsletter settings applied to buttondown.com/{newsletter.get('username')}", flush=True)
    return 0 if all(s == "ok" for s in results.values()) or any(s == "ok" for s in results.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())

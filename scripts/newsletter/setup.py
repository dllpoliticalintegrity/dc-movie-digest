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


def site_settings() -> dict[str, Any]:
    return yaml.safe_load((ROOT / "site.yaml").read_text()) or {}


def setting_groups(settings: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """The payloads to PATCH, keyed by a name used in the run's output."""
    site = (settings.get("url") or "https://damovies.org").rstrip("/")
    name = settings.get("name") or "Da MoVies"
    return {
        "identity": {
            "name": name,
            "description": ("The week's films worth leaving the house for around Washington, DC: 35mm and 70mm prints, "
                            "restorations, museum and festival screenings and one-night-only shows, with showtimes. Every Thursday."),
            "from_name": name,
            "timezone": "America/New_York",
            "tint_color": "#c1121f",
            "icon": f"{site}/newsletter/icon.png",
            "icon_alt_text": f"{name} marquee icon",
            "image": f"{site}/newsletter/wordmark.png",
            "subscription_redirect_url": f"{site}/newsletter?status=pending",
            "subscription_confirmation_redirect_url": f"{site}/newsletter?status=confirmed",
        },
        "templates": {
            "template": "classic",
            "archive_theme": "classic",
        },
        "header_footer": {
            "header": (DESIGN / "header.html").read_text().strip(),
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
    groups = setting_groups(settings)
    if a.dry_run:
        print(json.dumps({g: {k: (v[:80] + "…" if isinstance(v, str) and len(v) > 80 else v) for k, v in payload.items()}
                          for g, payload in groups.items()}, indent=2))
        return 0
    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if not api_key:
        print("::error::BUTTONDOWN_API_KEY is not set", flush=True)
        return 1
    username = ((settings.get("newsletter") or {}).get("username") or "").strip() or None
    newsletter = find_newsletter(api_key, username)
    results = apply(api_key, newsletter["id"], groups)
    for group, status in results.items():
        level = "notice" if status == "ok" else "warning"
        print(f"::{level}::buttondown {group}: {status}", flush=True)
    print(f"::notice::newsletter settings applied to buttondown.com/{newsletter.get('username')}", flush=True)
    return 0 if all(s == "ok" for s in results.values()) or any(s == "ok" for s in results.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())

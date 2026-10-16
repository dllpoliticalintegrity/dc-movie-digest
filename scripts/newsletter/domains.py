"""
Custom domains for the newsletter: tell Buttondown the sending and hosting
domains from scripts/site.yaml, read back the DNS records it wants, create
them in Cloudflare when a DNS token is available, and ask Buttondown to
verify. Safe to re-run; prints the records either way.

    python -m scripts.newsletter.domains            # apply (needs BUTTONDOWN_API_KEY; CLOUDFLARE_DNS_TOKEN optional)
    python -m scripts.newsletter.domains --dry-run  # only show what would be done

Cloudflare token: My Profile → API Tokens → "Edit zone DNS" template, scoped
to the site's zone. Every record is created DNS-only (no proxy), which
Buttondown requires.
"""
from __future__ import annotations
import argparse
import logging
import os
import sys
from typing import Any
import requests
from scripts.newsletter.setup import API, find_newsletter, site_settings

log = logging.getLogger(__name__)
CF = "https://api.cloudflare.com/client/v4"


def bd_headers(api_key: str) -> dict[str, str]:
    return {"Authorization": f"Token {api_key}", "Content-Type": "application/json"}


def patch_newsletter(api_key: str, newsletter_id: str, payload: dict[str, Any]) -> tuple[bool, str]:
    r = requests.patch(f"{API}/newsletters/{newsletter_id}", json=payload, headers=bd_headers(api_key), timeout=30)
    return r.ok, (r.text[:300] if not r.ok else "ok")


def sending_requirements(api_key: str, newsletter_id: str, force: bool = False) -> dict[str, Any]:
    r = requests.get(f"{API}/newsletters/{newsletter_id}/sending-domain", headers=bd_headers(api_key), params={"force": "true"} if force else None, timeout=60)
    r.raise_for_status()
    return r.json()


def hosting_requirement(api_key: str, newsletter_id: str) -> dict[str, Any] | None:
    """Buttondown's record for the archive domain, or None when no hosting domain is set (404)."""
    r = requests.get(f"{API}/newsletters/{newsletter_id}/hosting-domain", headers=bd_headers(api_key), timeout=30)
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json()


def plan_records(sending: dict[str, Any] | None, hosting: dict[str, Any] | None) -> list[dict[str, str]]:
    """
    The DNS records to hold: {type, name, content} from Buttondown's answers.
    Buttondown lists both of its setups for a sending domain: the "managed" one
    (two NS records delegating the subdomain to it) and the "manual" one (DKIM,
    bounce, tracking, MX, DMARC records). They are alternatives; the managed
    pair is what Buttondown recommends and what Cloudflare's guide describes,
    so when it is offered only those are planned.
    """
    out: list[dict[str, str]] = []
    reqs = (sending or {}).get("requirements") or []
    managed = [r for r in reqs if str(r.get("context") or "").lower() == "managed" or str(r.get("record_type") or "").upper() == "NS"]
    for req in managed or reqs:
        rtype = str(req.get("record_type") or "").upper()
        name = str(req.get("name") or "")
        values = req.get("required_values") or ([req.get("required_value")] if req.get("required_value") else [])
        for v in values:
            if rtype and name and v:
                out.append({"type": rtype, "name": name, "content": str(v)})
    if hosting and hosting.get("domain"):
        rtype = str(hosting.get("record_type") or "CNAME").upper()
        for v in hosting.get("data") or []:
            out.append({"type": rtype, "name": str(hosting["domain"]), "content": str(v)})
    # the same name may be listed twice (e.g. two NS values): keep order, drop exact duplicates
    seen: set[tuple[str, str, str]] = set()
    unique = []
    for r in out:
        key = (r["type"], r["name"].lower().rstrip("."), r["content"].rstrip("."))
        if key not in seen:
            seen.add(key)
            unique.append(r)
    return unique


def cf_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}


def cf_zone_id(token: str, zone_name: str) -> str:
    r = requests.get(f"{CF}/zones", headers=cf_headers(token), params={"name": zone_name}, timeout=30)
    r.raise_for_status()
    zones = r.json().get("result") or []
    if not zones:
        raise RuntimeError(f"Cloudflare: no zone named {zone_name} is reachable with this token")
    return zones[0]["id"]


def cf_upsert(token: str, zone_id: str, record: dict[str, str]) -> str:
    """Create the record, or update it if a record of that type and name exists with other content. Returns what happened."""
    params = {"type": record["type"], "name": record["name"]}
    r = requests.get(f"{CF}/zones/{zone_id}/dns_records", headers=cf_headers(token), params=params, timeout=30)
    r.raise_for_status()
    existing = r.json().get("result") or []
    body = {"type": record["type"], "name": record["name"], "content": record["content"], "ttl": 1, "proxied": False}
    same = [e for e in existing if e.get("content", "").rstrip(".") == record["content"].rstrip(".")]
    if same:
        if same[0].get("proxied"):
            requests.patch(f"{CF}/zones/{zone_id}/dns_records/{same[0]['id']}", json={"proxied": False}, headers=cf_headers(token), timeout=30).raise_for_status()
            return "unproxied"
        return "present"
    # NS and TXT names may legitimately hold several values; CNAME names hold one
    if existing and record["type"] == "CNAME":
        requests.patch(f"{CF}/zones/{zone_id}/dns_records/{existing[0]['id']}", json=body, headers=cf_headers(token), timeout=30).raise_for_status()
        return "updated"
    requests.post(f"{CF}/zones/{zone_id}/dns_records", json=body, headers=cf_headers(token), timeout=30).raise_for_status()
    return "created"


def zone_of(domain: str) -> str:
    """mail.damovies.org → damovies.org (the registrable domain, two labels)."""
    parts = domain.strip(".").split(".")
    return ".".join(parts[-2:])


def print_records(records: list[dict[str, str]], sending: dict[str, Any] | None) -> None:
    valid = {str(r.get("name") or ""): r.get("is_valid") for r in (sending or {}).get("requirements") or []}
    print(f"{'TYPE':<6} {'NAME':<36} {'OK':<8} VALUE")
    for r in records:
        ok = valid.get(r["name"])
        print(f"{r['type']:<6} {r['name']:<36} {('yes' if ok else ('' if ok is None else 'not yet')):<8} {r['content']}")


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args(argv)

    settings = site_settings()
    nl = settings.get("newsletter") or {}
    sending_domain = (nl.get("sending_domain") or "").strip()
    hosting_domain = (nl.get("hosting_domain") or "").strip()
    from_address = (nl.get("from_address") or "").strip()
    if not sending_domain and not hosting_domain:
        print("site.yaml: no sending_domain or hosting_domain set; nothing to do")
        return 0
    api_key = os.environ.get("BUTTONDOWN_API_KEY", "").strip()
    if not api_key:
        print("BUTTONDOWN_API_KEY not set", file=sys.stderr)
        return 2
    cf_token = os.environ.get("CLOUDFLARE_DNS_TOKEN", "").strip()
    newsletter = find_newsletter(api_key, (nl.get("username") or "").strip())
    newsletter_id = newsletter["id"] if isinstance(newsletter, dict) else str(newsletter)

    if a.dry_run:
        current = requests.get(f"{API}/newsletters/{newsletter_id}", headers=bd_headers(api_key), timeout=30).json()
        print("currently in Buttondown:")
        for field in ("email_domain", "email_address", "domain"):
            print(f"  {field:<14} {current.get(field) or '(not set)'}")
        try:
            sd = sending_requirements(api_key, newsletter_id)
            print(f"  sending domain {sd.get('domain')}: status {sd.get('status')}")
        except requests.HTTPError as e:
            print(f"  sending domain: {e.response.status_code if e.response is not None else e}")
        print(f"would set email_domain={sending_domain or '-'} domain={hosting_domain or '-'} email_address={from_address or '-'} on newsletter {newsletter_id}")
        print("Cloudflare DNS token:", "present (records would be created)" if cf_token else "absent (records would be printed for manual entry)")
        return 0

    # 1. tell Buttondown the domains
    if sending_domain:
        ok, why = patch_newsletter(api_key, newsletter_id, {"email_domain": sending_domain})
        log.info("buttondown: sending domain %s → %s", sending_domain, why)
    hosting_ok = False
    if hosting_domain:
        hosting_ok, why = patch_newsletter(api_key, newsletter_id, {"domain": hosting_domain})
        log.info("buttondown: hosting domain %s → %s", hosting_domain, why)
        if not hosting_ok:
            print(f"::warning::Buttondown refused the hosting domain {hosting_domain}: {why}", flush=True)

    # 2. the records it wants
    sending = sending_requirements(api_key, newsletter_id) if sending_domain else None
    hosting = hosting_requirement(api_key, newsletter_id) if hosting_ok else None
    records = plan_records(sending, hosting)
    if not records:
        print("::warning::Buttondown listed no DNS records yet; check Settings → Domains in Buttondown")
        return 0

    # 3. create them in Cloudflare, or print them
    if cf_token:
        zone = zone_of(sending_domain or hosting_domain)
        zone_id = cf_zone_id(cf_token, zone)
        for r in records:
            what = cf_upsert(cf_token, zone_id, r)
            log.info("cloudflare: %s %s → %s: %s", r["type"], r["name"], r["content"][:50], what)
        if sending_domain:
            sending = sending_requirements(api_key, newsletter_id, force=True)
    else:
        print("::notice::No CLOUDFLARE_DNS_TOKEN: add these records in Cloudflare → DNS → Records, each as DNS only (grey cloud)")

    print()
    print_records(records, sending)
    if sending:
        print(f"\nsending domain status: {sending.get('status')}" + (f" · warnings: {sending.get('warnings')}" if sending.get("warnings") else ""))
    if hosting:
        print(f"hosting domain status: {hosting.get('status')}")

    # 4. the From address, once the sending domain is valid
    if from_address and sending and sending.get("status") == "valid":
        ok, why = patch_newsletter(api_key, newsletter_id, {"email_address": from_address})
        log.info("buttondown: from address %s → %s", from_address, why)
        print(f"::notice::from address {from_address}: {why}")
    elif from_address:
        print(f"::notice::from address {from_address} will be set once the sending domain verifies; re-run this workflow after the records propagate")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

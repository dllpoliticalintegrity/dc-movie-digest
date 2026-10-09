"""Fill in lat/lng for theaters in scripts/theaters.yaml that lack them.

Uses the US Census Bureau geocoder (free, no key). Addresses it cannot match,
such as street intersections on the Mall, are reported and left for a person
to fill in by hand. The yaml is edited as text so its comments survive.

    python -m scripts.geocode_theaters            # write coordinates
    python -m scripts.geocode_theaters --dry-run  # only print them
"""
from __future__ import annotations
import argparse
import re
from pathlib import Path
import requests
import yaml

YAML_PATH = Path(__file__).resolve().parent / "theaters.yaml"
CENSUS_URL = "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress"
# Anything farther than this from downtown DC is a bad match (Culpeper is ~100 km out).
MAX_KM_FROM_DC = 150
DC = (38.8977, -77.0365)


def census_geocode(address: str) -> tuple[float, float] | None:
    r = requests.get(
        CENSUS_URL,
        params={"address": address, "benchmark": "Public_AR_Current", "format": "json"},
        timeout=60,
    )
    r.raise_for_status()
    matches = r.json().get("result", {}).get("addressMatches") or []
    if not matches:
        return None
    c = matches[0]["coordinates"]
    return round(float(c["y"]), 6), round(float(c["x"]), 6)


def km_from_dc(lat: float, lng: float) -> float:
    from math import asin, cos, radians, sin, sqrt
    dlat, dlng = radians(lat - DC[0]), radians(lng - DC[1])
    a = sin(dlat / 2) ** 2 + cos(radians(DC[0])) * cos(radians(lat)) * sin(dlng / 2) ** 2
    return 6371 * 2 * asin(sqrt(a))


def insert_coords(text: str, slug: str, lat: float, lng: float) -> str:
    """Add lat/lng lines right after the theater's address line."""
    pattern = re.compile(rf"(- slug: {re.escape(slug)}\n(?:  .*\n)*?  address: .*\n)")
    new, n = pattern.subn(lambda m: m.group(1) + f"  lat: {lat}\n  lng: {lng}\n", text, count=1)
    if n != 1:
        raise ValueError(f"could not find the address line for {slug}")
    return new


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    text = YAML_PATH.read_text()
    missing = []
    for t in yaml.safe_load(text):
        if t.get("lat") is not None and t.get("lng") is not None:
            continue
        coords = census_geocode(t["address"])
        if coords is None or km_from_dc(*coords) > MAX_KM_FROM_DC:
            missing.append(t["slug"])
            print(f"NO MATCH  {t['slug']}: {t['address']}")
            continue
        print(f"{t['slug']}: {coords[0]}, {coords[1]}  ({km_from_dc(*coords):.1f} km from downtown)")
        text = insert_coords(text, t["slug"], *coords)
    if not args.dry_run:
        YAML_PATH.write_text(text)
    if missing:
        print(f"\nAdd lat/lng by hand for: {', '.join(missing)}")


if __name__ == "__main__":
    main()

"""Regal theaters around DC, read from Fandango's listings (see scripts/shared/fandango.py).

regmovies.com sits behind a Cloudflare challenge, so Fandango is the source;
links still point at the theater's page on Regal's site.
Theaters are the theaters.yaml entries with `source: regal` and a `fandango_id`.
"""
from __future__ import annotations
from typing import Any
from scripts.shared.fandango import FandangoSource
from scripts.shared.source import main_for


class RegalSource(FandangoSource):
    source_key = "regal"
    schedule = "55 9 * * *"

    def chain_page(self, theater: dict[str, Any], day: str) -> str:
        return f"{theater['url']}?date={day}"


if __name__ == "__main__":
    main_for(RegalSource)

"""AMC theaters around DC, read from Fandango's listings (see scripts/shared/fandango.py).

amctheatres.com answers every scripted request with a Cloudflare challenge, so
Fandango is the source; links still point at the theater's page on AMC's site.
Theaters are the theaters.yaml entries with `source: amc` and a `fandango_id`.
"""
from __future__ import annotations
from typing import Any
from scripts.shared.fandango import FandangoSource
from scripts.shared.source import main_for


class AMCSource(FandangoSource):
    source_key = "amc"
    schedule = "50 9 * * *"

    def chain_page(self, theater: dict[str, Any], day: str) -> str:
        return f"{theater['url']}/showtimes?date={day}"


if __name__ == "__main__":
    main_for(AMCSource)

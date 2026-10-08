from __future__ import annotations
import argparse
import logging
from dataclasses import dataclass
from typing import Any, TypedDict
from .staging import upsert_staging_batch, call_promote_pending, call_prune_stale

log = logging.getLogger(__name__)

RawCandidate = dict[str, Any]


class ExtractedScreening(TypedDict):
    external_id: str
    payload: dict[str, Any]


@dataclass
class RunMetrics:
    fetched: int = 0
    staged: int = 0
    approved: int = 0
    rejected: int = 0
    pruned: int = 0
    reasons: dict[str, int] | None = None


class SourceBase:
    """Base class for all showtime sources.

    Subclasses provide:
      - source_key: str   (also used as DB key)
      - schedule:   str   (cron expression for GH Actions; not used at runtime)
      - fetch():    return list of RawCandidate
      - extract():  RawCandidate -> 0..N ExtractedScreening

    A payload is a dict with the keys of public.screenings minus the bookkeeping
    columns: title, start_at (ISO 8601 with offset), theater (theaters.yaml slug),
    and optionally film_year, director, runtime_min, format, series, description,
    poster_url, end_at, url, cost_text, source_url.

    `lists_full_schedule = True` means every run sees the theater's complete
    upcoming schedule, so future screenings the run did not see are removed
    (cancellations, reschedules). Leave it False for sources that only expose a
    window (e.g. "this week") or a feed of additions.
    """

    source_key: str = ""
    schedule: str = ""
    lists_full_schedule: bool = False

    def fetch(self) -> list[RawCandidate]:
        raise NotImplementedError

    def extract(self, raw: RawCandidate) -> list[ExtractedScreening]:
        raise NotImplementedError

    def on_success(self) -> None:
        """Hook called after a real (non-dry) run has staged and promoted its screenings.

        Sources that track a cursor should persist it here rather than in fetch(),
        so a failed extraction does not advance the cursor and --dry-run stays read-only.
        """

    def run(self, dry_run: bool = False, limit: int | None = None) -> dict[str, Any]:
        if not self.source_key:
            raise RuntimeError("Subclass must set source_key")

        log.info("source=%s starting (dry_run=%s, limit=%s)", self.source_key, dry_run, limit)
        raw_items = self.fetch()
        fetched = len(raw_items)

        extracted: list[ExtractedScreening] = []
        for raw in raw_items:
            extracted.extend(self.extract(raw))
            if limit is not None and len(extracted) >= limit:
                extracted = extracted[:limit]
                break

        if dry_run:
            log.info(
                "source=%s DRY RUN fetched=%d would_stage=%d",
                self.source_key, fetched, len(extracted),
            )
            for ex in extracted[:8]:
                p = ex["payload"]
                log.info("  candidate: %s", {k: p.get(k) for k in ("title", "film_year", "start_at", "theater", "format")})
            return {
                "fetched": fetched, "staged": 0, "approved": 0, "rejected": 0, "pruned": 0, "reasons": {},
            }

        staged = upsert_staging_batch(
            self.source_key,
            ((ex["external_id"], ex["payload"]) for ex in extracted),
        )
        rows = call_promote_pending(self.source_key)
        approved = sum(r.get("approved", 0) for r in rows)
        rejected = sum(r.get("rejected", 0) for r in rows)
        reasons: dict[str, int] = {}
        for r in rows:
            for k, v in (r.get("reasons") or {}).items():
                reasons[k] = reasons.get(k, 0) + int(v)

        pruned = 0
        # Only prune when the run actually saw a schedule and was not truncated:
        # an empty fetch (site down, markup changed) must not wipe the listings.
        if self.lists_full_schedule and limit is None and extracted:
            pruned = call_prune_stale(self.source_key, [ex["external_id"] for ex in extracted])

        self.on_success()

        log.info(
            "source=%s fetched=%d staged=%d approved=%d rejected=%d pruned=%d reasons=%s",
            self.source_key, fetched, staged, approved, rejected, pruned, reasons,
        )
        return {
            "fetched": fetched, "staged": staged, "approved": approved,
            "rejected": rejected, "pruned": pruned, "reasons": reasons,
        }


def main_for(cls: type[SourceBase]) -> None:
    """Standard CLI entrypoint for any SourceBase subclass."""
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--limit", type=int, default=None)
    args = p.parse_args()
    metrics = cls().run(dry_run=args.dry_run, limit=args.limit)
    print(metrics)

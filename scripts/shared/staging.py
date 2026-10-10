from __future__ import annotations
from typing import Any, Iterable
from .supabase import get_supabase_client, execute

UPSERT_CHUNK = 500


def upsert_staging(source: str, external_id: str, payload: dict[str, Any]) -> None:
    sb = get_supabase_client()
    execute(sb.table("staging_screenings").upsert(
        {
            "source": source,
            "external_id": external_id,
            "raw_payload": payload,
            "status": "pending",
            "reject_reason": None,
            "promoted_event_id": None,
        },
        on_conflict="source,external_id",
    ))


def upsert_staging_batch(source: str, items: Iterable[tuple[str, dict[str, Any]]]) -> int:
    sb = get_supabase_client()
    rows = [
        {
            "source": source,
            "external_id": eid,
            "raw_payload": payload,
            "status": "pending",
            "reject_reason": None,
            "promoted_event_id": None,
        }
        for eid, payload in items
    ]
    if not rows:
        return 0
    # Multiplex chains list thousands of showtimes; keep each request small.
    for i in range(0, len(rows), UPSERT_CHUNK):
        execute(sb.table("staging_screenings").upsert(rows[i:i + UPSERT_CHUNK], on_conflict="source,external_id"))
    return len(rows)


def call_promote_pending(source: str | None = None) -> list[dict[str, Any]]:
    sb = get_supabase_client()
    res = execute(sb.rpc("promote_pending_screenings", {"p_source": source}))
    return res.data or []


def call_prune_stale(source: str, seen_external_ids: list[str]) -> int:
    """Remove this source's future screenings that the latest full listing did not include."""
    sb = get_supabase_client()
    res = execute(sb.rpc("prune_stale_screenings", {"p_source": source, "p_seen_ids": seen_external_ids}))
    return int(res.data or 0)

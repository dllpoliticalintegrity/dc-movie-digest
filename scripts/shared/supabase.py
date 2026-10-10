from __future__ import annotations
import logging
import os
import random
import time
from typing import Any, Callable
import httpx
from postgrest.exceptions import APIError
from supabase import create_client, Client

log = logging.getLogger(__name__)

_client: Client | None = None

# Responses worth a second try: the gateway in front of Postgres hiccuped
# (502/503/504), or we were told to slow down (429). PostgREST's own errors
# carry codes like "PGRST202" or "42703" and are never retried.
TRANSIENT_STATUSES = {429, 502, 503, 504}
ATTEMPTS = 4
BACKOFF_S = 2.0   # 2, 4, 8 s between attempts, plus up to a second of jitter


def get_supabase_client() -> Client:
    global _client
    if _client is None:
        url = os.environ["SUPABASE_URL"]
        key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        _client = create_client(url, key)
    return _client


def reset_for_tests() -> None:
    global _client
    _client = None


def is_transient(exc: BaseException) -> bool:
    if isinstance(exc, httpx.TransportError):      # connect / read timeouts, dropped connections
        return True
    if isinstance(exc, APIError):
        try:
            return int(exc.code) in TRANSIENT_STATUSES   # type: ignore[arg-type]
        except (TypeError, ValueError):
            return False
    return False


def execute(query: Any, *, attempts: int = ATTEMPTS, sleep: Callable[[float], None] = time.sleep) -> Any:
    """`query.execute()`, retried on transient gateway errors.

    Every call the pipeline makes is safe to repeat (upserts keyed by source and
    id, updates by id, promote/prune run as one transaction), so a retry can
    never double-apply anything. The supabase client already retries reads on
    503/520; this covers 502/504/429, dropped connections, and writes.
    """
    for attempt in range(1, attempts + 1):
        try:
            return query.execute()
        except Exception as e:
            if attempt == attempts or not is_transient(e):
                raise
            delay = BACKOFF_S * 2 ** (attempt - 1) + random.random()
            log.warning("supabase: transient error (%s); retrying in %.0fs (%d/%d)", e, delay, attempt, attempts)
            sleep(delay)
    raise AssertionError("unreachable")

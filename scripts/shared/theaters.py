"""Loader for the theater and area registries (scripts/theaters.yaml, scripts/areas.yaml).

The registry is the single source of truth for venue metadata: scrapers only
emit a theater slug, and the frontend reads the same yaml at build time.
"""
from __future__ import annotations
from functools import lru_cache
from pathlib import Path
from typing import Any
import yaml

ROOT = Path(__file__).resolve().parents[1]


@lru_cache(maxsize=1)
def load_theaters() -> dict[str, dict[str, Any]]:
    data = yaml.safe_load((ROOT / "theaters.yaml").read_text()) or []
    return {t["slug"]: t for t in data}


@lru_cache(maxsize=1)
def load_areas() -> dict[str, dict[str, Any]]:
    data = yaml.safe_load((ROOT / "areas.yaml").read_text()) or []
    return {a["slug"]: a for a in data}


def theater(slug: str) -> dict[str, Any]:
    try:
        return load_theaters()[slug]
    except KeyError as e:
        raise KeyError(f"unknown theater slug {slug!r}; add it to scripts/theaters.yaml") from e

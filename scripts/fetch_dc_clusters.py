"""Download DC's Neighborhood Clusters (DC GIS, Administrative_Other_Boundaries
layer 17), simplify them, and write src/data/dc-neighborhood-clusters.json for
the map page.

The service sends no CORS header, so the site cannot load it at runtime; the
raw file is also 1.6 MB. Douglas-Peucker at ~8 m and 5-decimal coordinates
bring it to a small fraction of that with no visible change at city zoom.

    python -m scripts.fetch_dc_clusters
"""
from __future__ import annotations
import json
from pathlib import Path
import requests

SOURCE = (
    "https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/"
    "Administrative_Other_Boundaries_WebMercator/MapServer/17/query"
)
OUT = Path(__file__).resolve().parents[1] / "src" / "data" / "dc-neighborhood-clusters.json"
TOLERANCE = 0.00008   # degrees, about 8 m
KEEP = ("NAME", "NBH_NAMES", "TYPE")


def _perp_dist(p, a, b) -> float:
    (x, y), (x1, y1), (x2, y2) = p, a, b
    dx, dy = x2 - x1, y2 - y1
    if dx == 0 and dy == 0:
        return ((x - x1) ** 2 + (y - y1) ** 2) ** 0.5
    t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)))
    return ((x - (x1 + t * dx)) ** 2 + (y - (y1 + t * dy)) ** 2) ** 0.5


def simplify_line(points: list, tol: float) -> list:
    """Iterative Douglas-Peucker; keeps both endpoints."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        lo, hi = stack.pop()
        best, idx = 0.0, -1
        for i in range(lo + 1, hi):
            d = _perp_dist(points[i], points[lo], points[hi])
            if d > best:
                best, idx = d, i
        if idx != -1 and best > tol:
            keep[idx] = True
            stack += [(lo, idx), (idx, hi)]
    return [p for p, k in zip(points, keep) if k]


def simplify_ring(ring: list, tol: float) -> list | None:
    out = simplify_line(ring, tol)
    out = [[round(x, 5), round(y, 5)] for x, y in out]
    if out[0] != out[-1]:
        out.append(out[0])
    return out if len(out) >= 4 else None


def simplify_geometry(geom: dict, tol: float) -> dict:
    if geom["type"] == "Polygon":
        rings = [r for r in (simplify_ring(r, tol) for r in geom["coordinates"]) if r]
        return {"type": "Polygon", "coordinates": rings}
    polys = []
    for poly in geom["coordinates"]:
        rings = [r for r in (simplify_ring(r, tol) for r in poly) if r]
        if rings:
            polys.append(rings)
    return {"type": "MultiPolygon", "coordinates": polys}


def main() -> None:
    r = requests.get(SOURCE, params={"outFields": "*", "where": "1=1", "f": "geojson"}, timeout=120)
    r.raise_for_status()
    raw = r.json()
    features = []
    for f in raw["features"]:
        props = {k: f["properties"].get(k) for k in KEEP}
        features.append({"type": "Feature", "properties": props, "geometry": simplify_geometry(f["geometry"], TOLERANCE)})
    features.sort(key=lambda f: int(f["properties"]["NAME"].split()[-1]))
    out = {
        "type": "FeatureCollection",
        "attribution": "Neighborhood Clusters: DC Office of Planning, via Open Data DC",
        "features": features,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    print(f"wrote {OUT.relative_to(OUT.parents[2])}: {len(features)} clusters, {OUT.stat().st_size // 1024} KB "
          f"(source {len(r.content) // 1024} KB)")


if __name__ == "__main__":
    main()

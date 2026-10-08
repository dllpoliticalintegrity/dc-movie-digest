import yaml
from pathlib import Path
from scripts.shared.theaters import load_theaters, load_areas, theater

ROOT = Path(__file__).resolve().parents[1]


def test_registry_is_consistent():
    theaters = load_theaters()
    areas = load_areas()
    sources = {s["key"]: s for s in yaml.safe_load((ROOT / "scripts/sources.yaml").read_text())}
    assert theaters and areas
    for slug, t in theaters.items():
        assert t["area"] in areas, f"{slug}: unknown area {t['area']}"
        assert t["kind"] in ("indoor", "outdoor")
        if t["enabled"]:
            assert t["source"] in sources, f"{slug}: enabled theater needs a source in sources.yaml"
            assert sources[t["source"]]["enabled"], f"{slug}: its source {t['source']} is disabled"


def test_every_scraper_emits_known_theater_slugs():
    theaters = load_theaters()
    from scripts.data_import.afisilver.run import THEATER as afi
    from scripts.data_import.suns.run import THEATER as suns
    from scripts.data_import.avalon.run import THEATER as avalon
    from scripts.data_import.miracle.run import THEATER as miracle
    from scripts.data_import.greenbelt.run import THEATER as greenbelt
    from scripts.data_import.nga.run import THEATER as nga
    from scripts.data_import.alamo.run import CINEMAS
    from scripts.data_import.smithsonian.run import VENUES
    from scripts.data_import.landmark.run import THEATERS as landmark
    slugs = {afi, suns, avalon, miracle, greenbelt, nga, "packard-campus", "library-of-congress"}
    slugs |= set(CINEMAS.values()) | set(VENUES.values()) | {v[0] for v in landmark.values()}
    missing = slugs - set(theaters)
    assert not missing, f"scrapers reference unknown theaters: {missing}"


def test_theater_lookup_raises_helpfully():
    assert theater("afi-silver")["name"].startswith("AFI Silver")
    try:
        theater("nope")
    except KeyError as e:
        assert "theaters.yaml" in str(e)
    else:
        raise AssertionError("expected KeyError")

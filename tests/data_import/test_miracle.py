from datetime import datetime
from pathlib import Path
import pytz
from scripts.data_import.miracle.run import MiracleSource, parse_sessions, _start

FX = Path("tests/fixtures/miracle")
ET = pytz.timezone("America/New_York")


def test_parse_sessions_uses_json_ld():
    rows = parse_sessions(FX.joinpath("sessions.html").read_text())
    assert [(r["title"], r["start"]) for r in rows] == [
        ("Selma", "2026-11-06T19:00:00-05:00"),
        ("Selma", "2026-11-07T14:00:00-05:00"),
    ]
    assert rows[0]["duration_min"] == 127
    assert rows[0]["url"].startswith("https://ticketing.useast.veezi.com/purchase/2909")


def test_html_fallback_resolves_year_less_dates():
    html = FX.joinpath("sessions.html").read_text().replace('type="application/ld+json"', 'type="text/x-disabled"')
    rows = parse_sessions(html)
    assert len(rows) == 2 and rows[0]["date_text"] == "Friday 6, November" and rows[0]["time_text"] == "7:00 PM"
    start = _start(rows[0], today=ET.localize(datetime(2026, 10, 8)))
    assert start.isoformat() == "2026-11-06T19:00:00-05:00"


def test_extract_payload():
    rows = parse_sessions(FX.joinpath("sessions.html").read_text())
    [ex] = MiracleSource().extract(rows[0])
    p = ex["payload"]
    assert p["theater"] == "miracle-theatre" and p["title"] == "Selma"
    assert p["start_at"] == "2026-11-06T19:00:00-05:00" and p["end_at"] == "2026-11-06T21:07:00-05:00"
    assert ex["external_id"] != MiracleSource().extract(rows[1])[0]["external_id"]

import json
import re
from datetime import date, datetime
import responses
from scripts.instagram import export
from scripts.instagram.post import Storage

SB = "https://x.supabase.co"
OBJ = f"{SB}/storage/v1/object"


class Clock(datetime):
    """Noon on the fixtures' day, so their folders never age past the 30 days that pruning keeps."""
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 11, 24, 12, 0, tzinfo=tz)


def make_folder(tmp_path, monkeypatch):
    monkeypatch.setattr(export, "datetime", Clock)
    monkeypatch.setattr(export.data, "load_dotenv", lambda: None)
    monkeypatch.setenv("SUPABASE_URL", SB)
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "svc")
    d = tmp_path / "2026-11-24"
    d.mkdir()
    for name in ("01-pick.jpg", "02-today.jpg"):
        (d / name).write_bytes(b"\xff\xd8\xff" + b"0" * 100)
    (d / "post.json").write_text(json.dumps({"date": "2026-11-24", "images": ["01-pick.jpg", "02-today.jpg"],
                                             "caption": "Today in DC", "pick": {"title": "Touch of Evil"}}))


def add_tiktok(tmp_path):
    d = tmp_path / "2026-11-24"
    (d / "tiktok").mkdir()
    (d / "tiktok" / "01-pick.jpg").write_bytes(b"\xff\xd8\xff" + b"0" * 100)
    post = json.loads((d / "post.json").read_text())
    post["tiktok"] = ["tiktok/01-pick.jpg"]
    (d / "post.json").write_text(json.dumps(post))


def add_week_and_tomorrow(tmp_path):
    d = tmp_path / "2026-11-24"
    (d / "week-01.jpg").write_bytes(b"\xff\xd8\xff" + b"0" * 100)
    post = json.loads((d / "post.json").read_text())
    post["week"] = {"start": "2026-11-24", "end": "2026-11-30", "images": ["week-01.jpg"], "caption": "This week in DC"}
    (d / "weekend-01.jpg").write_bytes(b"\xff\xd8\xff" + b"0" * 100)
    post["weekend"] = {"start": "2026-11-27", "end": "2026-11-29", "images": ["weekend-01.jpg"], "caption": "This weekend in DC"}
    (d / "post.json").write_text(json.dumps(post))
    n = tmp_path / "2026-11-25"
    n.mkdir()
    (n / "01-pick.jpg").write_bytes(b"\xff\xd8\xff" + b"0" * 100)
    (n / "post.json").write_text(json.dumps({"date": "2026-11-25", "images": ["01-pick.jpg"], "caption": "Wednesday", "pick": {"title": "Yi Yi"}}))


@responses.activate
def test_export_uploads_images_then_latest_json(tmp_path, monkeypatch, capsys):
    make_folder(tmp_path, monkeypatch)
    responses.add(responses.GET, f"{SB}/storage/v1/bucket/instagram", status=404, json={})
    responses.add(responses.POST, f"{SB}/storage/v1/bucket", json={"name": "instagram"})
    for name in ("2026-11-24/01-pick.jpg", "2026-11-24/02-today.jpg", "latest.json"):
        responses.add(responses.POST, f"{OBJ}/instagram/{name}", json={})
    responses.add(responses.POST, f"{OBJ}/list/instagram", json=[{"name": "2026-11-24"}, {"name": "latest.json"}])

    assert export.main(["--date", "2026-11-24", "--dir", str(tmp_path)]) == 0
    assert "/instagram page" in capsys.readouterr().out
    created = next(c for c in responses.calls if c.request.url == f"{SB}/storage/v1/bucket")
    assert json.loads(created.request.body) == {"id": "instagram", "name": "instagram", "public": True}
    uploads = [c.request for c in responses.calls if c.request.url.startswith(f"{OBJ}/instagram/")]
    assert [u.url.rsplit("/", 1)[1] for u in uploads] == ["01-pick.jpg", "02-today.jpg", "latest.json"]
    assert uploads[0].headers["Content-Type"] == "image/jpeg" and uploads[0].headers["x-upsert"] == "true"
    latest = json.loads(uploads[2].body)
    assert latest["date"] == "2026-11-24" and latest["caption"] == "Today in DC" and latest["pick"] == "Touch of Evil"
    assert latest["images"] == ["2026-11-24/01-pick.jpg", "2026-11-24/02-today.jpg"]
    assert [st["key"] for st in latest["sets"]] == ["today"] and latest["sets"][0]["images"] == latest["images"]
    assert not any(c.request.method == "DELETE" for c in responses.calls)


@responses.activate
def test_nothing_to_export_and_missing_credentials(tmp_path, monkeypatch, capsys):
    make_folder(tmp_path, monkeypatch)
    assert export.main(["--date", "2026-11-25", "--dir", str(tmp_path)]) == 0
    assert "nothing to export" in capsys.readouterr().out
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY")
    assert export.main(["--date", "2026-11-24", "--dir", str(tmp_path)]) == 1
    assert "not exported" in capsys.readouterr().out
    assert len(responses.calls) == 0


@responses.activate
def test_prune_removes_only_old_dated_folders():
    responses.add(responses.POST, f"{OBJ}/list/instagram", json=[{"name": "2026-10-01"}, {"name": "2026-11-20"}, {"name": "latest.json"}])
    responses.add(responses.POST, f"{OBJ}/list/instagram", json=[{"name": "01-pick.jpg"}, {"name": "02-today.jpg"}])
    responses.add(responses.DELETE, f"{OBJ}/instagram", json=[])
    assert export.prune(Storage(SB, "svc"), date(2026, 11, 24)) == 2
    assert json.loads(responses.calls[1].request.body)["prefix"] == "2026-10-01/"
    assert json.loads(responses.calls[2].request.body) == {"prefixes": ["2026-10-01/01-pick.jpg", "2026-10-01/02-today.jpg"]}


@responses.activate
def test_export_publishes_today_tomorrow_the_weekend_and_the_week(tmp_path, monkeypatch):
    make_folder(tmp_path, monkeypatch)
    add_week_and_tomorrow(tmp_path)
    add_tiktok(tmp_path)
    responses.add(responses.GET, f"{SB}/storage/v1/bucket/instagram", json={"id": "instagram", "public": True})
    responses.add_callback(responses.POST, re.compile(rf"{re.escape(OBJ)}/instagram/.+"), callback=lambda req: (200, {}, "{}"))
    responses.add(responses.POST, f"{OBJ}/list/instagram", json=[])

    assert export.main(["--date", "2026-11-24", "--dir", str(tmp_path)]) == 0
    uploads = [c.request for c in responses.calls if c.request.url.startswith(f"{OBJ}/instagram/")]
    assert [u.url.split("/instagram/", 1)[1] for u in uploads] == [
        "2026-11-24/01-pick.jpg", "2026-11-24/02-today.jpg", "2026-11-24/tiktok/01-pick.jpg", "2026-11-25/01-pick.jpg", "2026-11-24/weekend-01.jpg", "2026-11-24/week-01.jpg", "latest.json"]
    latest = json.loads(uploads[-1].body)
    assert [(st["key"], st["date"], st["images"]) for st in latest["sets"]] == [
        ("today", "2026-11-24", ["2026-11-24/01-pick.jpg", "2026-11-24/02-today.jpg"]),
        ("tomorrow", "2026-11-25", ["2026-11-25/01-pick.jpg"]),
        ("weekend", "2026-11-27", ["2026-11-24/weekend-01.jpg"]),
        ("week", "2026-11-24", ["2026-11-24/week-01.jpg"])]
    assert latest["sets"][1]["pick"] == "Yi Yi" and latest["sets"][2]["end"] == "2026-11-29" and latest["sets"][3]["end"] == "2026-11-30"
    assert latest["sets"][3]["caption"] == "This week in DC" and "files" not in latest["sets"][0]
    assert latest["sets"][0]["tiktok"] == ["2026-11-24/tiktok/01-pick.jpg"] and "tiktok" not in latest["sets"][1]
    assert "tiktok_files" not in latest["sets"][0]


@responses.activate
def test_a_full_twenty_image_carousel_is_exported(tmp_path, monkeypatch):
    make_folder(tmp_path, monkeypatch)
    d = tmp_path / "2026-11-24"
    names = [f"{i:02d}-film.jpg" for i in range(1, 21)]
    for n in names:
        (d / n).write_bytes(b"\xff\xd8\xff" + b"0" * 100)
    post = json.loads((d / "post.json").read_text())
    post["images"] = names
    (d / "post.json").write_text(json.dumps(post))
    responses.add(responses.GET, f"{SB}/storage/v1/bucket/instagram", json={"id": "instagram", "public": True})
    responses.add_callback(responses.POST, re.compile(rf"{re.escape(OBJ)}/instagram/.+"), callback=lambda req: (200, {}, "{}"))
    responses.add(responses.POST, f"{OBJ}/list/instagram", json=[])
    assert export.main(["--date", "2026-11-24", "--dir", str(tmp_path)]) == 0
    latest = json.loads(next(c.request.body for c in responses.calls if c.request.url.endswith("/latest.json")))
    assert len(latest["sets"][0]["images"]) == 20

import json
from datetime import date
import responses
from scripts.instagram import export
from scripts.instagram.post import Storage

SB = "https://x.supabase.co"
OBJ = f"{SB}/storage/v1/object"


def make_folder(tmp_path, monkeypatch):
    monkeypatch.setattr(export.data, "load_dotenv", lambda: None)
    monkeypatch.setenv("SUPABASE_URL", SB)
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "svc")
    d = tmp_path / "2026-11-24"
    d.mkdir()
    for name in ("01-pick.jpg", "02-today.jpg"):
        (d / name).write_bytes(b"\xff\xd8\xff" + b"0" * 100)
    (d / "post.json").write_text(json.dumps({"date": "2026-11-24", "images": ["01-pick.jpg", "02-today.jpg"],
                                             "caption": "Today in DC", "pick": {"title": "Touch of Evil"}}))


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

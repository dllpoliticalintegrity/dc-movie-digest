import json
import pytest
import responses
from scripts.instagram import post, token

SB = "https://x.supabase.co"
IG = f"{post.GRAPH}/{post.API_VERSION}"
ENV = {"INSTAGRAM_ACCESS_TOKEN": "tok", "INSTAGRAM_USER_ID": "17", "SUPABASE_URL": SB, "SUPABASE_SERVICE_ROLE_KEY": "svc"}


@pytest.fixture
def folder(tmp_path, monkeypatch):
    for k in ENV:
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setattr(post.data, "load_dotenv", lambda: None)
    d = tmp_path / "2026-11-24"
    d.mkdir()
    for name in ("01-pick.jpg", "02-today.jpg"):
        (d / name).write_bytes(b"\xff\xd8\xff" + b"0" * 100)
    (d / "post.json").write_text(json.dumps({"date": "2026-11-24", "images": ["01-pick.jpg", "02-today.jpg"], "caption": "Today in DC"}))
    return tmp_path


def run(folder, *args):
    return post.main(["--date", "2026-11-24", "--dir", str(folder), *args])


@responses.activate
def test_dry_run_makes_no_request_without_credentials(folder, capsys):
    assert run(folder, "--dry-run") == 0
    out = capsys.readouterr().out
    assert "DRY RUN" in out and "carousel, 2 image(s)" in out and "Today in DC" in out
    assert "missing INSTAGRAM_ACCESS_TOKEN" in out
    assert len(responses.calls) == 0


@responses.activate
def test_dry_run_with_a_token_only_reads(folder, capsys, monkeypatch):
    for k, v in ENV.items():
        monkeypatch.setenv(k, v)
    responses.add(responses.GET, f"{IG}/me", json={"user_id": "17", "username": "damovies"})
    assert run(folder, "--dry-run") == 0
    assert "Token is valid for @damovies" in capsys.readouterr().out
    assert [c.request.method for c in responses.calls] == ["GET"]


def mock_storage(posted=None):
    responses.add(responses.GET, f"{SB}/storage/v1/object/public/instagram/2026-11-24/posted.json",
                  json=posted or {}, status=200 if posted else 404)
    responses.add(responses.GET, f"{SB}/storage/v1/bucket/instagram", json={"id": "instagram", "public": True})
    responses.add(responses.POST, f"{SB}/storage/v1/object/instagram/2026-11-24/01-pick.jpg", json={})
    responses.add(responses.POST, f"{SB}/storage/v1/object/instagram/2026-11-24/02-today.jpg", json={})
    responses.add(responses.POST, f"{SB}/storage/v1/object/instagram/2026-11-24/posted.json", json={})


@responses.activate
def test_publishes_a_carousel_and_marks_the_day(folder, capsys, monkeypatch):
    for k, v in ENV.items():
        monkeypatch.setenv(k, v)
    mock_storage()
    for cid in ("c1", "c2", "car"):
        responses.add(responses.POST, f"{IG}/17/media", json={"id": cid})
        responses.add(responses.GET, f"{IG}/{cid}", json={"status_code": "FINISHED"})
    responses.add(responses.POST, f"{IG}/17/media_publish", json={"id": "m9"})
    responses.add(responses.GET, f"{IG}/m9", json={"permalink": "https://www.instagram.com/p/abc/"})

    assert run(folder) == 0
    assert "posted 2 image(s)" in capsys.readouterr().out
    bodies = [c.request.body for c in responses.calls if c.request.url == f"{IG}/17/media"]
    assert "is_carousel_item=true" in bodies[0] and "object%2Fpublic%2Finstagram%2F2026-11-24%2F01-pick.jpg" in bodies[0]
    assert "media_type=CAROUSEL" in bodies[2] and "children=c1%2Cc2" in bodies[2] and "caption=Today+in+DC" in bodies[2]
    assert "caption" not in bodies[0]
    publish = next(c for c in responses.calls if c.request.url.endswith("/media_publish"))
    assert publish.request.body == "creation_id=car" and publish.request.headers["Authorization"] == "Bearer tok"
    marker = responses.calls[-1].request
    assert marker.url.endswith("/posted.json") and json.loads(marker.body)["permalink"].endswith("/abc/")


@responses.activate
def test_does_not_post_the_same_day_twice(folder, capsys, monkeypatch):
    for k, v in ENV.items():
        monkeypatch.setenv(k, v)
    mock_storage(posted={"id": "m9", "permalink": "https://www.instagram.com/p/abc/"})
    assert run(folder) == 0
    assert "already posted" in capsys.readouterr().out
    assert len(responses.calls) == 1


@responses.activate
def test_an_instagram_error_fails_the_run_and_leaves_no_marker(folder, capsys, monkeypatch):
    for k, v in ENV.items():
        monkeypatch.setenv(k, v)
    mock_storage()
    responses.add(responses.POST, f"{IG}/17/media", json={"error": {"message": "Only photo or video can be accepted as media type."}}, status=400)
    assert run(folder) == 1
    assert "not posted" in capsys.readouterr().out
    assert not any(c.request.url.endswith("/posted.json") and c.request.method == "POST" for c in responses.calls)


@responses.activate
def test_nothing_to_post_and_bad_folders(folder, capsys, tmp_path):
    assert post.main(["--date", "2026-11-25", "--dir", str(folder)]) == 0
    assert "nothing to post" in capsys.readouterr().out
    (folder / "2026-11-24" / "02-today.jpg").write_bytes(b"\x89PNG")
    assert run(folder, "--dry-run") == 1
    assert "not a JPEG" in capsys.readouterr().out
    assert len(responses.calls) == 0


def test_missing_credentials_stop_a_real_run(folder, capsys):
    assert run(folder) == 1
    assert "missing INSTAGRAM_ACCESS_TOKEN" in capsys.readouterr().out


@responses.activate
def test_token_refresh(monkeypatch, capsys):
    monkeypatch.setattr(token.data, "load_dotenv", lambda: None)
    monkeypatch.setenv("INSTAGRAM_ACCESS_TOKEN", "old")
    responses.add(responses.GET, token.URL, json={"access_token": "new", "token_type": "bearer", "expires_in": 5183944})
    assert token.main(["--print"]) == 0
    out = capsys.readouterr().out
    assert "valid for 59 days" in out and out.strip().endswith("new")
    assert "grant_type=ig_refresh_token" in responses.calls[0].request.url

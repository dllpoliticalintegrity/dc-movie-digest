import json
import re
import pytest
import responses
from scripts.tiktok import client, connect, draft

SB = "https://x.supabase.co"
STORE = f"{SB}/storage/v1/object"
API = client.API
MEDIA = "https://damovies.org/media"
ENV = {"TIKTOK_CLIENT_KEY": "ck", "TIKTOK_CLIENT_SECRET": "cs", "SUPABASE_URL": SB, "SUPABASE_SERVICE_ROLE_KEY": "svc"}


@pytest.fixture
def out(tmp_path, monkeypatch):
    for k in list(ENV) + ["TIKTOK_MEDIA_BASE", "TIKTOK_REDIRECT_URI"]:
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setattr(draft.data, "load_dotenv", lambda: None)
    monkeypatch.setattr(connect.data, "load_dotenv", lambda: None)
    d = tmp_path / "2026-11-26"
    (d / "tiktok").mkdir(parents=True)
    for n in ("01-pick.jpg", "02-today.jpg", "weekend-01.jpg"):
        (d / "tiktok" / n).write_bytes(b"\xff\xd8\xff" + b"0" * 50)
    (d / "post.json").write_text(json.dumps({
        "date": "2026-11-26", "images": ["01-pick.jpg"], "caption": "Today in DC · Thursday, November 26\n\nPlaying today:",
        "tiktok": ["tiktok/01-pick.jpg", "tiktok/02-today.jpg"],
        "weekend": {"start": "2026-11-27", "end": "2026-11-29", "images": [], "caption": "This weekend in DC", "tiktok": ["tiktok/weekend-01.jpg"]},
    }))
    return tmp_path


def run(out, *args):
    return draft.main(["--date", "2026-11-26", "--dir", str(out), *args])


def set_env(monkeypatch):
    for k, v in ENV.items():
        monkeypatch.setenv(k, v)


def media_ok(*names):
    for n in names:
        responses.add(responses.HEAD, f"{MEDIA}/2026-11-26/tiktok/{n}", status=200, content_type="image/jpeg")


def test_utf16_cut_counts_like_tiktok():
    assert client.utf16_cut("abc", 2) == "ab"
    assert client.utf16_cut("a🎬b", 2) == "a"          # the emoji takes two units
    assert client.utf16_cut("a🎬b", 3) == "a🎬"


def test_pick_set(out):
    s = draft.pick_set(out, __import__("datetime").date(2026, 11, 26), "weekend")
    assert s == {"date": "2026-11-26", "paths": ["2026-11-26/tiktok/weekend-01.jpg"], "caption": "This weekend in DC"}
    assert draft.pick_set(out, __import__("datetime").date(2026, 11, 26), "week") is None
    assert draft.pick_set(out, __import__("datetime").date(2026, 11, 26), "tomorrow") is None


@responses.activate
def test_dry_run_sends_nothing(out, capsys):
    media_ok("01-pick.jpg", "02-today.jpg")
    assert run(out, "--dry-run") == 0
    text = capsys.readouterr().out
    assert "DRY RUN" in text and f"{MEDIA}/2026-11-26/tiktok/01-pick.jpg" in text and "all reachable" in text
    assert "Title (35/90): Today in DC · Thursday, November 26" in text and "missing TIKTOK_CLIENT_KEY" in text
    assert all(c.request.method == "HEAD" for c in responses.calls)


def test_not_connected_is_a_notice_not_a_failure(out, capsys):
    assert run(out) == 0
    assert "no draft was sent" in capsys.readouterr().out


def store_mocks(login=True, marker=None):
    responses.add(responses.GET, f"{SB}/storage/v1/bucket/tiktok", json={"id": "tiktok", "public": False})
    responses.add(responses.GET, f"{STORE}/authenticated/tiktok/drafts/2026-11-26-today.json",
                  json=marker or {}, status=200 if marker else 400)
    responses.add(responses.GET, f"{STORE}/authenticated/tiktok/token.json",
                  json={"refresh_token": "r1"} if login else {}, status=200 if login else 400)
    responses.add_callback(responses.POST, re.compile(rf"{re.escape(STORE)}/tiktok/.+"), callback=lambda req: (200, {}, "{}"))


@responses.activate
def test_sends_a_photo_draft_and_keeps_the_new_login(out, monkeypatch, capsys):
    set_env(monkeypatch)
    monkeypatch.setattr(client, "POLL_SECONDS", 0)
    store_mocks()
    media_ok("01-pick.jpg", "02-today.jpg")
    responses.add(responses.POST, f"{API}/oauth/token/", json={"access_token": "a2", "refresh_token": "r2", "open_id": "o", "scope": "user.info.basic,video.upload", "refresh_expires_in": 31536000})
    responses.add(responses.POST, f"{API}/post/publish/content/init/", json={"data": {"publish_id": "p_1"}, "error": {"code": "ok"}})
    responses.add(responses.POST, f"{API}/post/publish/status/fetch/", json={"data": {"status": "PROCESSING_DOWNLOAD"}, "error": {"code": "ok"}})
    responses.add(responses.POST, f"{API}/post/publish/status/fetch/", json={"data": {"status": "SEND_TO_USER_INBOX"}, "error": {"code": "ok"}})

    assert run(out) == 0
    assert "in the TikTok inbox as a draft" in capsys.readouterr().out
    token_req = next(c.request for c in responses.calls if c.request.url == f"{API}/oauth/token/")
    assert "grant_type=refresh_token" in token_req.body and "refresh_token=r1" in token_req.body
    writes = [c.request for c in responses.calls if c.request.method == "POST" and c.request.url.startswith(f"{STORE}/tiktok/")]
    assert writes[0].url.endswith("/token.json") and json.loads(writes[0].body)["refresh_token"] == "r2"
    assert "access_token" not in json.loads(writes[0].body)
    init = next(c.request for c in responses.calls if c.request.url.endswith("/content/init/"))
    body = json.loads(init.body)
    assert init.headers["Authorization"] == "Bearer a2"
    assert body["media_type"] == "PHOTO" and body["post_mode"] == "MEDIA_UPLOAD"
    assert body["source_info"] == {"source": "PULL_FROM_URL", "photo_cover_index": 0,
                                   "photo_images": [f"{MEDIA}/2026-11-26/tiktok/01-pick.jpg", f"{MEDIA}/2026-11-26/tiktok/02-today.jpg"]}
    assert body["post_info"] == {"title": "Today in DC · Thursday, November 26", "description": "Today in DC · Thursday, November 26\n\nPlaying today:"}
    assert writes[-1].url.endswith("/drafts/2026-11-26-today.json") and json.loads(writes[-1].body)["publish_id"] == "p_1"


@responses.activate
def test_a_set_is_sent_once(out, monkeypatch, capsys):
    set_env(monkeypatch)
    store_mocks(marker={"sent_at": "2026-11-26T12:30:00+00:00"})
    assert run(out) == 0
    assert "already sent" in capsys.readouterr().out
    assert not any("tiktokapis" in c.request.url for c in responses.calls)


@responses.activate
def test_unreachable_photos_stop_before_tiktok_is_called(out, monkeypatch, capsys):
    set_env(monkeypatch)
    store_mocks()
    responses.add(responses.HEAD, re.compile(rf"{re.escape(MEDIA)}/.+"), status=404)
    assert run(out) == 1
    assert "could not fetch 2 photo(s)" in capsys.readouterr().out
    assert not any("tiktokapis" in c.request.url for c in responses.calls)


@responses.activate
def test_no_login_and_a_failed_draft_are_errors(out, monkeypatch, capsys):
    set_env(monkeypatch)
    store_mocks(login=False)
    assert run(out) == 1
    assert "run the tiktok-connect workflow" in capsys.readouterr().out

    responses.reset()
    monkeypatch.setattr(client, "POLL_SECONDS", 0)
    store_mocks()
    media_ok("01-pick.jpg", "02-today.jpg")
    responses.add(responses.POST, f"{API}/oauth/token/", json={"access_token": "a2", "refresh_token": "r2"})
    responses.add(responses.POST, f"{API}/post/publish/content/init/", json={"data": {"publish_id": "p_1"}, "error": {"code": "ok"}})
    responses.add(responses.POST, f"{API}/post/publish/status/fetch/", json={"data": {"status": "FAILED", "fail_reason": "photo_pull_failed"}, "error": {"code": "ok"}})
    assert run(out) == 1
    assert "photo_pull_failed" in capsys.readouterr().out
    assert not any(c.request.url.endswith("/drafts/2026-11-26-today.json") and c.request.method == "POST" for c in responses.calls)


@responses.activate
def test_tiktok_api_errors_are_reported(out, monkeypatch, capsys):
    set_env(monkeypatch)
    store_mocks()
    media_ok("01-pick.jpg", "02-today.jpg")
    responses.add(responses.POST, f"{API}/oauth/token/", json={"access_token": "a2", "refresh_token": "r2"})
    responses.add(responses.POST, f"{API}/post/publish/content/init/", status=403,
                  json={"error": {"code": "unaudited_client_can_only_post_to_private_accounts", "message": "private only", "log_id": "L"}})
    assert run(out) == 1
    assert "unaudited_client_can_only_post_to_private_accounts" in capsys.readouterr().out


def test_connect_prints_the_login_link(out, monkeypatch, capsys):
    monkeypatch.setenv("TIKTOK_CLIENT_KEY", "ck")
    assert connect.main([]) == 0
    link = capsys.readouterr().out.splitlines()[2]
    assert link.startswith("https://www.tiktok.com/v2/auth/authorize/?client_key=ck&scope=user.info.basic%2Cvideo.upload&response_type=code")
    assert "redirect_uri=https%3A%2F%2Fdamovies.org%2Ftiktok%2Fcallback" in link and "&state=" in link


@responses.activate
def test_connect_keeps_the_login_only_with_the_draft_scope(out, monkeypatch, capsys):
    set_env(monkeypatch)
    responses.add(responses.POST, f"{API}/oauth/token/", json={"access_token": "a", "refresh_token": "r", "scope": "user.info.basic", "refresh_expires_in": 31536000})
    assert connect.main(["c0de"]) == 1
    assert "does not allow drafts" in capsys.readouterr().out
    form = responses.calls[0].request.body
    assert "grant_type=authorization_code" in form and "code=c0de" in form and "redirect_uri=https%3A%2F%2Fdamovies.org%2Ftiktok%2Fcallback" in form

    responses.reset()
    responses.add(responses.POST, f"{API}/oauth/token/", json={"access_token": "a", "refresh_token": "r", "scope": "user.info.basic,video.upload", "refresh_expires_in": 31536000})
    responses.add(responses.GET, f"{SB}/storage/v1/bucket/tiktok", status=404, json={})
    responses.add(responses.POST, f"{SB}/storage/v1/bucket", json={})
    responses.add(responses.POST, f"{STORE}/tiktok/token.json", json={})
    assert connect.main(["c0de"]) == 0
    assert "connected" in capsys.readouterr().out
    assert json.loads(responses.calls[2].request.body)["public"] is False
    assert json.loads(responses.calls[3].request.body)["refresh_token"] == "r"


@responses.activate
def test_a_public_bucket_is_refused():
    responses.add(responses.GET, f"{SB}/storage/v1/bucket/tiktok", json={"id": "tiktok", "public": True})
    with pytest.raises(client.TikTokError, match="is public"):
        client.PrivateStore(SB, "svc").ensure_bucket()

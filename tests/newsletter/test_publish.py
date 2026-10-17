import json
from datetime import date
import responses
import scripts.newsletter.publish as pub
from tests.newsletter.test_build import ROWS

SETTINGS = {"url": "https://damovies.org", "newsletter": {"username": "damovies", "contact_email": "dcmoviedigest@gmail.com"}}


def test_default_start_is_the_day_after_the_send():
    assert pub.default_start(date(2026, 10, 15)) == date(2026, 10, 16)


def test_files_only_without_an_api_key(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda start, days=10: ROWS)
    monkeypatch.setattr(pub, "site_settings", lambda: SETTINGS)
    monkeypatch.delenv("BUTTONDOWN_API_KEY", raising=False)
    monkeypatch.setattr(pub, "create_email", lambda *a, **k: (_ for _ in ()).throw(AssertionError("must not be called")))
    assert pub.main(["--start", "2026-10-16", "--out", str(tmp_path)]) == 0
    md = tmp_path / "newsletter-2026-10-16.md"
    assert md.exists() and (tmp_path / "newsletter-2026-10-16.html").exists()
    assert md.read_text().startswith("Movies in DC: October 16–25\nThe Devils, Pan's Labyrinth, Gilda, and much more...\n\n# Weekly Specials")
    assert "dcmoviedigest@gmail.com" in md.read_text()
    assert "BUTTONDOWN_API_KEY not set" in capsys.readouterr().out


def test_creates_a_draft_or_sends(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda start, days=10: ROWS)
    monkeypatch.setattr(pub, "site_settings", lambda: SETTINGS)
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k-123")
    calls = []

    def fake_create(issue, markdown, api_key, publish=False):
        calls.append((issue.title, api_key, publish, markdown[:18]))
        return {"id": "em_42", "status": "about_to_send" if publish else "draft"}

    monkeypatch.setattr(pub, "create_email", fake_create)
    assert pub.main(["--start", "2026-10-16", "--out", str(tmp_path)]) == 0
    assert calls == [("Movies in DC: October 16–25", "k-123", False, "<div style=\"backgr")]
    assert "draft ready — https://buttondown.com/emails/em_42" in capsys.readouterr().out
    assert pub.main(["--week", "2026-10-16", "--out", str(tmp_path), "--publish"]) == 0   # --week still accepted
    assert calls[-1][2] is True


def test_empty_window_sends_nothing(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda start, days=10: [])
    monkeypatch.setattr(pub, "site_settings", lambda: SETTINGS)
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    monkeypatch.setattr(pub, "create_email", lambda *a, **k: (_ for _ in ()).throw(AssertionError("must not be called")))
    assert pub.main(["--start", "2026-10-16", "--out", str(tmp_path)]) == 0
    assert "no screenings" in capsys.readouterr().out


@responses.activate
def test_create_email_posts_markdown_to_buttondown():
    responses.post(f"{pub.BUTTONDOWN_API}/emails", json={"id": "em_1", "status": "draft"}, status=201)
    issue = pub.build_issue(ROWS, date(2026, 10, 16))
    out = pub.create_email(issue, "<h2>Weekly Specials</h2>", "secret", publish=False)
    assert out["id"] == "em_1"
    req = responses.calls[0].request
    assert req.headers["Authorization"] == "Token secret"
    assert "X-Buttondown-Live-Dangerously" not in req.headers   # a draft needs no confirmation
    body = json.loads(req.body)
    assert body["subject"] == issue.title and body["status"] == "draft" and body["email_type"] == "public"
    assert body["slug"] == "week-of-2026-10-16" and body["description"] == issue.subtitle
    assert body["body"].startswith("<!-- buttondown-editor-mode: plaintext -->\n<h2>Weekly Specials</h2>")


@responses.activate
def test_create_email_reports_api_errors():
    responses.post(f"{pub.BUTTONDOWN_API}/emails", json={"detail": "nope"}, status=403)
    issue = pub.build_issue(ROWS, date(2026, 10, 16))
    try:
        pub.create_email(issue, "x", "k", publish=True)
    except RuntimeError as e:
        assert "HTTP 403" in str(e)
    else:
        raise AssertionError("expected RuntimeError")
    assert json.loads(responses.calls[0].request.body)["status"] == "about_to_send"
    assert responses.calls[0].request.headers["X-Buttondown-Live-Dangerously"] == "true"

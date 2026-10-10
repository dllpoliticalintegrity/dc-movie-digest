from datetime import date
import responses
import scripts.newsletter.publish as pub
from tests.newsletter.test_build import ROWS


def test_files_only_without_an_api_key(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda week, days=7: ROWS)
    monkeypatch.setattr(pub, "site_settings", lambda: {"url": "https://damovies.org"})
    monkeypatch.delenv("BUTTONDOWN_API_KEY", raising=False)
    monkeypatch.setattr(pub, "create_email", lambda *a, **k: (_ for _ in ()).throw(AssertionError("must not be called")))
    assert pub.main(["--week", "2026-10-15", "--out", str(tmp_path)]) == 0
    md = tmp_path / "newsletter-2026-10-15.md"
    assert md.exists() and (tmp_path / "newsletter-2026-10-15.html").exists()
    assert md.read_text().startswith("# This week at the movies: October 15–21")
    assert "BUTTONDOWN_API_KEY not set" in capsys.readouterr().out


def test_creates_a_draft_or_sends(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda week, days=7: ROWS)
    monkeypatch.setattr(pub, "site_settings", lambda: {"url": "https://damovies.org"})
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k-123")
    calls = []

    def fake_create(issue, markdown, api_key, publish=False):
        calls.append((issue.title, api_key, publish, markdown[:20]))
        return {"id": "em_42", "status": "about_to_send" if publish else "draft"}

    monkeypatch.setattr(pub, "create_email", fake_create)
    assert pub.main(["--week", "2026-10-15", "--out", str(tmp_path)]) == 0
    assert calls == [("This week at the movies: October 15–21", "k-123", False, "*7 films on 3 screen")]
    assert "draft ready — https://buttondown.com/emails/em_42" in capsys.readouterr().out
    assert pub.main(["--week", "2026-10-15", "--out", str(tmp_path), "--publish"]) == 0
    assert calls[-1][2] is True


def test_empty_week_sends_nothing(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda week, days=7: [])
    monkeypatch.setattr(pub, "site_settings", lambda: {"url": "https://damovies.org"})
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    monkeypatch.setattr(pub, "create_email", lambda *a, **k: (_ for _ in ()).throw(AssertionError("must not be called")))
    assert pub.main(["--week", "2026-10-15", "--out", str(tmp_path)]) == 0
    assert "no screenings" in capsys.readouterr().out


@responses.activate
def test_create_email_posts_markdown_to_buttondown():
    responses.post(f"{pub.BUTTONDOWN_API}/emails", json={"id": "em_1", "status": "draft"}, status=201)
    issue = pub.build_issue(ROWS, date(2026, 10, 15))
    out = pub.create_email(issue, "## Picks", "secret", publish=False)
    assert out["id"] == "em_1"
    req = responses.calls[0].request
    assert req.headers["Authorization"] == "Token secret"
    import json
    body = json.loads(req.body)
    assert body["subject"] == issue.title and body["status"] == "draft" and body["email_type"] == "public"
    assert body["slug"] == "week-of-2026-10-15" and body["description"] == issue.subtitle
    assert body["body"].startswith("<!-- buttondown-editor-mode: plaintext -->\n## Picks")
    assert body["image"] == "https://image.tmdb.org/t/p/w342/g.jpg"


@responses.activate
def test_create_email_reports_api_errors():
    responses.post(f"{pub.BUTTONDOWN_API}/emails", json={"detail": "nope"}, status=403)
    issue = pub.build_issue(ROWS, date(2026, 10, 15))
    try:
        pub.create_email(issue, "x", "k", publish=True)
    except RuntimeError as e:
        assert "HTTP 403" in str(e)
    else:
        raise AssertionError("expected RuntimeError")
    assert __import__("json").loads(responses.calls[0].request.body)["status"] == "about_to_send"

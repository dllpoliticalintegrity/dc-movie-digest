import json
from datetime import date
import responses
import scripts.newsletter.publish as pub
from tests.newsletter.test_build import ROWS

SETTINGS = {"url": "https://damovies.org", "newsletter": {"username": "damovies", "contact_email": "dcmoviedigest@gmail.com"}}


def test_default_start_is_the_day_after_the_send():
    assert pub.default_start(date(2026, 10, 15)) == date(2026, 10, 16)                      # Thursday → Friday
    assert pub.default_start(date(2026, 10, 18), edition="week") == date(2026, 10, 19)      # Sunday → Monday
    assert pub.default_start(date(2026, 10, 15), edition="digest") == date(2026, 10, 16)


def test_default_start_finds_the_next_friday_or_monday_on_other_days():
    assert pub.default_start(date(2026, 10, 13)) == date(2026, 10, 16)                      # Tuesday → Friday
    assert pub.default_start(date(2026, 10, 16)) == date(2026, 10, 23)                      # Friday → next Friday
    assert pub.default_start(date(2026, 10, 15), edition="week") == date(2026, 10, 19)      # Thursday → Monday
    assert pub.default_start(date(2026, 10, 19), edition="week") == date(2026, 10, 26)      # Monday → next Monday


def test_files_only_without_an_api_key(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda start, days=10: ROWS)
    monkeypatch.setattr(pub, "site_settings", lambda: SETTINGS)
    monkeypatch.delenv("BUTTONDOWN_API_KEY", raising=False)
    monkeypatch.setattr(pub, "create_email", lambda *a, **k: (_ for _ in ()).throw(AssertionError("must not be called")))
    assert pub.main(["--start", "2026-10-16", "--out", str(tmp_path), "--edition", "digest"]) == 0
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
    assert calls == [("Movies in DC this weekend: October 16–18", "k-123", False, "<div style=\"backgr")]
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


def test_each_edition_asks_for_its_own_days(monkeypatch, tmp_path):
    asked = []
    monkeypatch.setattr(pub, "fetch_rows", lambda start, days=10: asked.append((start, days)) or ROWS)
    monkeypatch.setattr(pub, "site_settings", lambda: SETTINGS)
    monkeypatch.delenv("BUTTONDOWN_API_KEY", raising=False)
    assert pub.main(["--edition", "weekend", "--start", "2026-10-16", "--out", str(tmp_path)]) == 0
    assert pub.main(["--edition", "week", "--start", "2026-10-19", "--out", str(tmp_path)]) == 0
    assert pub.main(["--edition", "digest", "--start", "2026-10-16", "--out", str(tmp_path)]) == 0
    assert asked == [(date(2026, 10, 16), 3), (date(2026, 10, 19), 7), (date(2026, 10, 16), 10)]
    assert (tmp_path / "newsletter-2026-10-19.md").read_text().startswith("Movies in DC this week: October 19–25\n")


@responses.activate
def test_each_edition_has_its_own_slug():
    responses.post(f"{pub.BUTTONDOWN_API}/emails", json={"id": "em_1", "status": "draft"}, status=201)
    pub.create_email(pub.build_issue(ROWS, date(2026, 10, 16), 3, edition="weekend"), "x", "k")
    pub.create_email(pub.build_issue(ROWS, date(2026, 10, 19), 7, edition="week"), "x", "k")
    slugs = [json.loads(c.request.body)["slug"] for c in responses.calls]
    editions = [json.loads(c.request.body)["metadata"]["edition"] for c in responses.calls]
    assert slugs == ["weekend-of-2026-10-16", "week-of-2026-10-19"] and editions == ["weekend", "week"]

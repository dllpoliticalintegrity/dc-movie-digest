from datetime import date
from pathlib import Path
import scripts.newsletter.publish as pub
from tests.newsletter.test_build import ROWS


def test_files_only_when_substack_is_not_configured(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda week, days=7: ROWS)
    monkeypatch.setattr(pub, "site_settings", lambda: {"url": "https://damovies.org", "substack_url": ""})
    monkeypatch.delenv("SUBSTACK_COOKIES", raising=False)
    created = []
    monkeypatch.setattr(pub, "create_draft", lambda *a, **k: created.append(a) or {})
    assert pub.main(["--week", "2026-10-15", "--out", str(tmp_path)]) == 0
    md = tmp_path / "newsletter-2026-10-15.md"
    assert md.exists() and (tmp_path / "newsletter-2026-10-15.html").exists()
    assert md.read_text().startswith("# This week at the movies: October 15–21")
    assert created == []
    assert "no substack_url" in capsys.readouterr().out


def test_creates_a_draft_when_configured(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda week, days=7: ROWS)
    monkeypatch.setattr(pub, "site_settings", lambda: {"url": "https://damovies.org", "substack_url": "https://damovies.substack.com"})
    monkeypatch.setenv("SUBSTACK_COOKIES", "substack.sid=abc")
    calls = []

    def fake_create(issue, markdown, publication, cookies, publish=False):
        calls.append((issue.title, publication, cookies, publish, markdown[:20]))
        return {"draft": {"id": 42, "draft_title": issue.title}}

    monkeypatch.setattr(pub, "create_draft", fake_create)
    assert pub.main(["--week", "2026-10-15", "--out", str(tmp_path)]) == 0
    assert calls == [("This week at the movies: October 15–21", "https://damovies.substack.com", "substack.sid=abc", False, "*7 films on 3 screen")]
    assert "https://damovies.substack.com/publish/post/42" in capsys.readouterr().out

    assert pub.main(["--week", "2026-10-15", "--out", str(tmp_path), "--publish"]) == 0
    assert calls[-1][3] is True


def test_empty_week_sends_nothing(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(pub, "fetch_rows", lambda week, days=7: [])
    monkeypatch.setattr(pub, "site_settings", lambda: {"url": "https://damovies.org", "substack_url": "https://x.substack.com"})
    monkeypatch.setenv("SUBSTACK_COOKIES", "substack.sid=abc")
    monkeypatch.setattr(pub, "create_draft", lambda *a, **k: (_ for _ in ()).throw(AssertionError("must not be called")))
    assert pub.main(["--week", "2026-10-15", "--out", str(tmp_path)]) == 0
    assert "no screenings" in capsys.readouterr().out


def test_create_draft_uses_python_substack(monkeypatch):
    import substack

    class FakeApi:
        def __init__(self, **kw):
            self.kw = kw

        def create_draft_from_markdown(self, **kw):
            self.draft_kw = kw
            return {"draft": {"id": 7}}

    made = {}
    monkeypatch.setattr(substack, "Api", lambda **kw: made.setdefault("api", FakeApi(**kw)))
    issue = pub.build_issue(ROWS, date(2026, 10, 15))
    out = pub.create_draft(issue, "# md", "https://d.substack.com", "substack.sid=x", publish=False)
    api = made["api"]
    assert out["draft"]["id"] == 7
    assert api.kw == {"cookies_string": "substack.sid=x", "publication_url": "https://d.substack.com"}
    assert api.draft_kw["title"] == issue.title and api.draft_kw["slug"] == "week-of-2026-10-15"
    assert api.draft_kw["publish"] is False and api.draft_kw["send"] is False

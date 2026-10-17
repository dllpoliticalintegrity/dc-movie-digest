import json
import responses
from scripts.newsletter import export_subscribers as ex


@responses.activate
def test_export_writes_subscribers_and_issue_analytics(tmp_path, monkeypatch, capsys):
    responses.get(f"{ex.API}/subscribers", json={"results": [
        {"id": "s1", "email_address": "a@example.com", "type": "regular", "creation_date": "2026-10-16T17:40:00+00:00", "source": "api", "referrer_url": "https://damovies.org/", "tags": ["x"], "open_count": 2, "open_rate": 0.5, "extra": "dropped"},
    ], "next": f"{ex.API}/subscribers?page=2"}, match=[responses.matchers.query_param_matcher({"page": "1"})])
    responses.get(f"{ex.API}/subscribers", json={"results": [
        {"id": "s2", "email_address": "b@example.com", "type": "unactivated", "creation_date": "2026-10-16T18:00:00+00:00", "tags": None},
    ], "next": None}, match=[responses.matchers.query_param_matcher({"page": "2"})])
    responses.get(f"{ex.API}/emails", json={"results": [
        {"id": "e1", "subject": "Movies in DC: October 16–25", "slug": "week-of-2026-10-16", "status": "sent", "publish_date": "2026-10-15T13:43:00+00:00", "absolute_url": "https://buttondown.com/damovies/archive/week-of-2026-10-16/"},
        {"id": "e0", "subject": "Draft", "status": "draft"},
    ], "next": None})
    responses.get(f"{ex.API}/emails/e1/analytics", json={"recipients": 70, "deliveries": 69, "opens": 40, "clicks": 12, "unsubscriptions": 1, "complaints": 0})
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    assert ex.main(["--out", str(tmp_path)]) == 0
    subs = json.loads((tmp_path / "subscribers.json").read_text())["subscribers"]
    assert [s["email_address"] for s in subs] == ["a@example.com", "b@example.com"]
    assert subs[0]["tags"] == ["x"] and subs[1]["tags"] == [] and "extra" not in subs[0]
    issues = json.loads((tmp_path / "issues.json").read_text())["issues"]
    assert issues == [{"id": "e1", "subject": "Movies in DC: October 16–25", "slug": "week-of-2026-10-16", "status": "sent", "publish_date": "2026-10-15T13:43:00+00:00",
                       "absolute_url": "https://buttondown.com/damovies/archive/week-of-2026-10-16/", "recipients": 70, "deliveries": 69, "opens": 40, "clicks": 12,
                       "unsubscriptions": 1, "complaints": 0, "permanent_failures": None, "temporary_failures": None, "replies": None, "page_views_lifetime": None}]
    out = capsys.readouterr().out
    assert "2 subscribers (1 regular, 1 unactivated), 1 sent issues" in out and "example.com" not in out

import json
from datetime import datetime, timezone
import responses
from scripts.newsletter import resubscribe_blocked as rb
from scripts.newsletter.requests_log import API


def _log(items):
    responses.get(f"{API}/api_requests", json={"results": items, "next": None})
    for it in items:
        responses.get(f"{API}/api_requests/{it['id']}", json={**it, "request_data": it.pop("_sent")})


@responses.activate
def test_blocked_attempts_dedupes_and_skips_test_domains():
    _log([
        {"id": "1", "creation_date": "2026-10-16T16:51:37+00:00", "status_code": 400, "method": "POST", "path": "/v1/subscribers", "_sent": json.dumps({"email_address": "Jane@Example.org"})},
        {"id": "2", "creation_date": "2026-10-16T16:51:28+00:00", "status_code": 400, "method": "POST", "path": "/v1/subscribers", "_sent": json.dumps({"email_address": "sam@mail.test"})},
        {"id": "3", "creation_date": "2026-10-16T15:00:00+00:00", "status_code": 400, "method": "POST", "path": "/v1/subscribers", "_sent": json.dumps({"email_address": "Pat@Gmail.com", "ip_address": "2601::1", "referrer_url": "https://damovies.org/"})},
        {"id": "4", "creation_date": "2026-10-16T14:00:00+00:00", "status_code": 400, "method": "POST", "path": "/v1/subscribers", "_sent": json.dumps({"email_address": "pat@gmail.com", "ip_address": "2601::1"})},
        {"id": "5", "creation_date": "2026-10-15T13:42:21+00:00", "status_code": 400, "method": "POST", "path": "/v1/emails", "_sent": json.dumps({"subject": "x"})},
    ])
    out = rb.blocked_attempts("k", datetime(2026, 10, 1, tzinfo=timezone.utc))
    assert [(e["email"], e["attempts"]) for e in out] == [("pat@gmail.com", 2)]
    assert out[0]["ip"] == "2601::1" and out[0]["referrer"] == "https://damovies.org/"


@responses.activate
def test_create_sends_the_confirmation_and_falls_back_to_the_bypass_header(capsys, monkeypatch):
    _log([{"id": "1", "creation_date": "2026-10-16T16:51:37+00:00", "status_code": 400, "method": "POST", "path": "/v1/subscribers", "_sent": json.dumps({"email_address": "pat@gmail.com", "ip_address": "2601::1"})}])
    answers = iter([
        (400, {"code": "subscriber_blocked", "detail": "This subscriber was blocked by your firewall."}),
        (201, {"email_address": "pat@gmail.com", "type": "unactivated"}),
    ])
    seen = []

    def cb(request):
        seen.append(request)
        status, body = next(answers)
        return (status, {}, json.dumps(body))

    responses.add_callback(responses.POST, f"{API}/subscribers", callback=cb, content_type="application/json")
    responses.get(f"{API}/subscribers/pat@gmail.com", json={"detail": "not found"}, status=404)
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    assert rb.main(["--days", "30"]) == 0
    assert len(seen) == 2
    first, second = (json.loads(r.body) for r in seen)
    assert first == {"email_address": "pat@gmail.com", "type": "unactivated", "ip_address": "2601::1"}
    assert "X-Buttondown-Bypass-Firewall" not in seen[0].headers
    assert seen[1].headers["X-Buttondown-Bypass-Firewall"] == "true"
    assert seen[0].headers["X-Buttondown-Collision-Behavior"] == "add"
    out = capsys.readouterr().out
    assert "created (confirmation email sent): 1" in out
    assert "pat@gmail.com" not in out and "p…@gmail.com" in out


@responses.activate
def test_leaves_people_already_on_the_list_alone(capsys, monkeypatch):
    _log([
        {"id": "1", "creation_date": "2026-10-16T16:51:37+00:00", "status_code": 400, "method": "POST", "path": "/v1/subscribers", "_sent": json.dumps({"email_address": "pat@gmail.com"})},
        {"id": "2", "creation_date": "2026-10-16T16:50:00+00:00", "status_code": 400, "method": "POST", "path": "/v1/subscribers", "_sent": json.dumps({"email_address": "kim@gmail.com"})},
    ])
    responses.get(f"{API}/subscribers/pat@gmail.com", json={"email_address": "pat@gmail.com", "type": "unactivated"})
    responses.get(f"{API}/subscribers/kim@gmail.com", json={"email_address": "kim@gmail.com", "type": "regular"})
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    assert rb.main([]) == 0
    assert not [c for c in responses.calls if c.request.method == "POST"]   # no second confirmation email
    out = capsys.readouterr().out
    assert "already subscribed: 1" in out and "confirmation email not yet clicked: 1" in out


@responses.activate
def test_dry_run_creates_nothing(capsys, monkeypatch):
    _log([{"id": "1", "creation_date": "2026-10-16T16:51:37+00:00", "status_code": 400, "method": "POST", "path": "/v1/subscribers", "_sent": json.dumps({"email_address": "pat@gmail.com"})}])
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    assert rb.main(["--dry-run"]) == 0
    assert "1 blocked address since" in capsys.readouterr().out
    assert all(c.request.method == "GET" for c in responses.calls)

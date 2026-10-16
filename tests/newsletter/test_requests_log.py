import responses
from scripts.newsletter import requests_log as rl


def test_mask_emails_keeps_the_first_letter_and_domain():
    assert rl.mask_emails('{"email_address": "daniel@example.com"}') == '{"email_address": "d…@example.com"}'


def test_explain_reads_buttondown_error_bodies():
    assert rl.explain({"response_data": '{"code":"subscriber_suppressed","detail":"This subscriber was blocked by your firewall."}'}) == "subscriber_suppressed — This subscriber was blocked by your firewall."
    assert rl.explain({"response_data": "not json"}) == "not json"
    assert rl.explain({}) == ""


@responses.activate
def test_lists_failures_across_pages_and_formats_them():
    page1 = [{"id": f"f{i}", "creation_date": "2026-10-15T13:00:00+00:00", "status_code": 200, "path": "/v1/api_requests", "method": "GET", "source": "python", "ip_address": "1.2.3.4"} for i in range(98)]
    page1 = [
        {"id": "a", "creation_date": "2026-10-15T13:42:21+00:00", "status_code": 400, "path": "/v1/emails", "method": "POST", "source": "python", "ip_address": "1.2.3.4"},
        {"id": "ok", "creation_date": "2026-10-15T13:40:00+00:00", "status_code": 201, "path": "/v1/emails", "method": "POST", "source": "python", "ip_address": "1.2.3.4"},
        *page1,
    ]
    responses.get(f"{rl.API}/api_requests", json={"results": page1}, match=[responses.matchers.query_param_matcher({"page": "1"}, strict_match=False)])
    responses.get(f"{rl.API}/api_requests", json={"results": [
        {"id": "b", "creation_date": "2026-10-11T04:00:00+00:00", "status_code": 400, "path": "/v1/subscribers", "method": "POST", "source": "api", "ip_address": "5.6.7.8"},
    ]}, match=[responses.matchers.query_param_matcher({"page": "2"}, strict_match=False)])
    from datetime import datetime, timezone
    rows = rl.list_requests("k", datetime(2026, 10, 1, tzinfo=timezone.utc))
    assert [r["id"] for r in rows] == ["a", "b"]
    details = {
        "a": {"response_data": '{"code":"sending_requires_confirmation","detail":"needs the header"}', "request_data": '{"subject":"Movies in DC"}'},
        "b": {"response_data": '{"code":"subscriber_suppressed","detail":"blocked by your firewall."}', "request_data": '{"email_address":"someone@example.com"}'},
    }
    text = rl.format_rows(rows, details)
    assert "2026-10-15 13:42:21  400  POST   /v1/emails" in text
    assert "sending_requires_confirmation — needs the header" in text
    assert "s…@example.com" in text and "someone@" not in text

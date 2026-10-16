import json
import responses
from scripts.newsletter import domains as dm
from scripts.newsletter.setup import API

SENDING = {
    "domain": "mail.damovies.org", "status": "pending", "warnings": [],
    "requirements": [
        {"record_type": "TXT", "name": "pm._domainkey.mail.damovies.org", "required_value": "k=rsa; p=ABC", "is_valid": False, "context": "manual"},
        {"record_type": "CNAME", "name": "pm-bounces.mail.damovies.org", "required_value": "pm.mtasv.net", "is_valid": False, "context": "manual"},
        {"record_type": "NS", "name": "mail.damovies.org", "required_values": ["ns1.buttondown.com", "ns2.buttondown.com"], "is_valid": False, "context": "managed"},
    ],
}
MANUAL_ONLY = {"domain": "mail.damovies.org", "status": "pending", "requirements": SENDING["requirements"][:2]}
HOSTING = {"domain": "news.damovies.org", "record_type": "CNAME", "data": ["custom-domains.buttondown.com"], "status": "pending"}


def test_plan_records_prefers_the_managed_setup_and_collects_every_value_once():
    recs = dm.plan_records(SENDING, HOSTING)
    assert recs == [
        {"type": "NS", "name": "mail.damovies.org", "content": "ns1.buttondown.com"},
        {"type": "NS", "name": "mail.damovies.org", "content": "ns2.buttondown.com"},
        {"type": "CNAME", "name": "news.damovies.org", "content": "custom-domains.buttondown.com"},
    ]
    assert dm.plan_records(MANUAL_ONLY, None) == [
        {"type": "TXT", "name": "pm._domainkey.mail.damovies.org", "content": "k=rsa; p=ABC"},
        {"type": "CNAME", "name": "pm-bounces.mail.damovies.org", "content": "pm.mtasv.net"},
    ]
    assert dm.plan_records(None, None) == []
    assert dm.zone_of("mail.damovies.org") == "damovies.org"


@responses.activate
def test_cf_upsert_creates_updates_or_leaves_records():
    zone = f"{dm.CF}/zones/z1/dns_records"
    # nothing there yet → create, DNS only
    responses.get(zone, json={"result": []}, match=[responses.matchers.query_param_matcher({"type": "NS", "name": "mail.damovies.org"})])
    responses.post(zone, json={"result": {"id": "r1"}}, status=200)
    assert dm.cf_upsert("t", "z1", {"type": "NS", "name": "mail.damovies.org", "content": "ns1.buttondown.com"}) == "created"
    assert json.loads(responses.calls[-1].request.body) == {"type": "NS", "name": "mail.damovies.org", "content": "ns1.buttondown.com", "ttl": 1, "proxied": False}
    # a proxied CNAME with the right target → unproxy it
    responses.get(zone, json={"result": [{"id": "r2", "content": "custom-domains.buttondown.com", "proxied": True}]}, match=[responses.matchers.query_param_matcher({"type": "CNAME", "name": "news.damovies.org"})])
    responses.patch(f"{zone}/r2", json={"result": {}})
    assert dm.cf_upsert("t", "z1", {"type": "CNAME", "name": "news.damovies.org", "content": "custom-domains.buttondown.com"}) == "unproxied"
    # a CNAME pointing elsewhere → update
    responses.get(zone, json={"result": [{"id": "r3", "content": "old.example.com", "proxied": False}]}, match=[responses.matchers.query_param_matcher({"type": "CNAME", "name": "old.damovies.org"})])
    responses.patch(f"{zone}/r3", json={"result": {}})
    assert dm.cf_upsert("t", "z1", {"type": "CNAME", "name": "old.damovies.org", "content": "custom-domains.buttondown.com"}) == "updated"


@responses.activate
def test_main_carries_on_when_the_hosting_domain_is_refused(monkeypatch, capsys):
    responses.get(f"{API}/newsletters", json={"results": [{"id": "nl_2", "username": "damovies"}]})
    responses.add_callback(responses.PATCH, f"{API}/newsletters/nl_2", callback=lambda req: (403, {}, '{"code":"forbidden"}') if "domain" in json.loads(req.body) and "email_domain" not in json.loads(req.body) else (200, {}, '{"id":"nl_2"}'), content_type="application/json")
    responses.get(f"{API}/newsletters/nl_2/sending-domain", json=SENDING)
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    monkeypatch.delenv("CLOUDFLARE_DNS_TOKEN", raising=False)
    monkeypatch.setattr(dm, "site_settings", lambda: {"newsletter": {"username": "damovies", "sending_domain": "mail.damovies.org", "hosting_domain": "news.damovies.org"}})
    assert dm.main([]) == 0
    out = capsys.readouterr().out
    assert "::warning::Buttondown refused the hosting domain news.damovies.org" in out
    assert "NS     mail.damovies.org" in out and "CNAME  news.damovies.org" not in out


@responses.activate
def test_main_sets_domains_prints_records_and_waits_for_verification(monkeypatch, capsys):
    responses.get(f"{API}/newsletters", json={"results": [{"id": "nl_2", "username": "damovies"}]})
    responses.patch(f"{API}/newsletters/nl_2", json={"id": "nl_2"})
    responses.get(f"{API}/newsletters/nl_2/sending-domain", json=SENDING)
    responses.get(f"{API}/newsletters/nl_2/hosting-domain", json=HOSTING)
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    monkeypatch.delenv("CLOUDFLARE_DNS_TOKEN", raising=False)
    monkeypatch.setattr(dm, "site_settings", lambda: {"newsletter": {"username": "damovies", "sending_domain": "mail.damovies.org", "hosting_domain": "news.damovies.org", "from_address": "newsletter@mail.damovies.org"}})
    assert dm.main([]) == 0
    patches = [json.loads(c.request.body) for c in responses.calls if c.request.method == "PATCH"]
    assert patches == [{"email_domain": "mail.damovies.org"}, {"domain": "news.damovies.org"}]   # the From address waits for verification
    out = capsys.readouterr().out
    assert "NS     mail.damovies.org" in out and "ns2.buttondown.com" in out
    assert "pm._domainkey" not in out   # the manual alternative is not listed when the managed pair is offered
    assert "CNAME  news.damovies.org" in out
    assert "sending domain status: pending" in out
    assert "will be set once the sending domain verifies" in out

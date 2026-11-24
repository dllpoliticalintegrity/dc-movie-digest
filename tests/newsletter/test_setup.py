import json
import responses
import scripts.newsletter.setup as setup


def test_setting_groups_read_the_design_files():
    groups = setup.setting_groups({"name": "Da MoVies", "url": "https://damovies.org"})
    assert groups["identity"]["image"] == "https://damovies.org/newsletter/wordmark.png"
    assert groups["identity"]["subscription_redirect_url"] == "https://damovies.org/newsletter/thanks"
    assert groups["templates"] == {"template": "classic", "archive_theme": "classic"}
    assert "{{ unsubscribe_url }}" in groups["header_footer"]["footer"]
    assert groups["header_footer"]["footer"].count("font-size:11px") == 4   # every footer paragraph, not just the wrapper
    assert 'href="https://www.instagram.com/damovies202/"' in groups["header_footer"]["footer"]
    assert 'href="https://www.tiktok.com/@damovies.org"' in groups["header_footer"]["footer"]
    assert 'src="https://damovies.org/newsletter/wordmark.png"' in groups["header_footer"]["header"]
    hosted = setup.setting_groups({"name": "Da MoVies", "url": "https://damovies.org"}, {"wordmark": "https://cdn.bd/w.png", "icon": "https://cdn.bd/i.png"})
    assert hosted["identity"]["image"] == "https://cdn.bd/w.png" and hosted["identity"]["icon"] == "https://cdn.bd/i.png"
    assert 'src="https://cdn.bd/w.png"' in hosted["header_footer"]["header"]
    assert "{{ confirmation_url }}" in groups["confirmation_email"]["custom_subscription_confirmation_email_text"]
    assert ".subject" in groups["email_css"]["css"]
    assert "--color-action" in groups["web_css"]["web_css"]


@responses.activate
def test_apply_patches_each_group_and_reports_refusals(monkeypatch, capsys):
    responses.get(f"{setup.API}/newsletters", json={"results": [{"id": "nl_1", "username": "other"}, {"id": "nl_2", "username": "damovies"}]})
    # the wordmark is already uploaded; the icon is not
    responses.get(f"{setup.API}/images", json={"results": [{"id": "im_1", "image": "https://cdn.bd/w.png", "metadata": {"name": "wordmark"}}]})
    responses.post(f"{setup.API}/images", json={"id": "im_2", "image": "https://cdn.bd/i.png", "metadata": {"name": "icon"}}, status=201)

    def patch_cb(request):
        body = json.loads(request.body)
        if "css" in body:
            return (402, {}, json.dumps({"detail": "Custom CSS requires a paid plan"}))
        return (200, {}, json.dumps({"id": "nl_2"}))

    responses.add_callback(responses.PATCH, f"{setup.API}/newsletters/nl_2", callback=patch_cb, content_type="application/json")
    monkeypatch.setenv("BUTTONDOWN_API_KEY", "k")
    monkeypatch.setattr(setup, "site_settings", lambda: {"name": "Da MoVies", "url": "https://damovies.org", "newsletter": {"username": "damovies"}})
    assert setup.main([]) == 0
    patches = [c for c in responses.calls if c.request.method == "PATCH"]
    assert len(patches) == 7 and all("/newsletters/nl_2" in c.request.url for c in patches)
    assert {"auditing_mode": "disabled"} in [json.loads(c.request.body) for c in patches]   # the firewall is switched off
    uploads = [c for c in responses.calls if c.request.method == "POST"]
    assert len(uploads) == 1 and b'filename="icon.png"' in uploads[0].request.body
    identity = json.loads(patches[0].request.body)
    assert identity["image"] == "https://cdn.bd/w.png" and identity["icon"] == "https://cdn.bd/i.png"
    assert 'src="https://cdn.bd/w.png"' in json.loads(patches[3].request.body)["header"]
    out = capsys.readouterr().out
    assert "::warning::buttondown email_css: refused: HTTP 402" in out
    assert "::notice::buttondown identity: ok" in out
    assert "applied to buttondown.com/damovies" in out


def test_dry_run_prints_payloads(monkeypatch, capsys):
    monkeypatch.setattr(setup, "site_settings", lambda: {"name": "Da MoVies", "url": "https://damovies.org"})
    assert setup.main(["--dry-run"]) == 0
    assert '"identity"' in capsys.readouterr().out

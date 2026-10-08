"""SourceBase.run() behaviour with the Supabase calls stubbed out."""
from scripts.shared import source as source_mod
from scripts.shared.source import SourceBase


class Fake(SourceBase):
    source_key = "fake"
    lists_full_schedule = True

    def __init__(self, items):
        self.items = items

    def fetch(self):
        return list(self.items)

    def extract(self, raw):
        return [{"external_id": raw["id"], "payload": {"title": raw["id"], "start_at": "2026-10-10T19:00:00-04:00", "theater": "afi-silver"}}]


def _stub(monkeypatch):
    calls = {"staged": [], "promoted": [], "pruned": []}
    monkeypatch.setattr(source_mod, "upsert_staging_batch", lambda src, items: calls["staged"].append(list(items)) or len(calls["staged"][-1]))
    monkeypatch.setattr(source_mod, "call_promote_pending", lambda src: calls["promoted"].append(src) or [{"approved": 2, "rejected": 0, "reasons": {}}])
    monkeypatch.setattr(source_mod, "call_prune_stale", lambda src, ids: calls["pruned"].append(ids) or 1)
    return calls


def test_dry_run_touches_nothing(monkeypatch):
    calls = _stub(monkeypatch)
    m = Fake([{"id": "a"}, {"id": "b"}]).run(dry_run=True)
    assert m["fetched"] == 2 and m["staged"] == 0
    assert calls == {"staged": [], "promoted": [], "pruned": []}


def test_real_run_stages_promotes_and_prunes(monkeypatch):
    calls = _stub(monkeypatch)
    m = Fake([{"id": "a"}, {"id": "b"}]).run()
    assert m["staged"] == 2 and m["approved"] == 2 and m["pruned"] == 1
    assert calls["promoted"] == ["fake"] and calls["pruned"] == [["a", "b"]]


def test_limit_or_empty_fetch_never_prunes(monkeypatch):
    calls = _stub(monkeypatch)
    Fake([{"id": "a"}, {"id": "b"}]).run(limit=1)
    Fake([]).run()
    assert calls["pruned"] == []

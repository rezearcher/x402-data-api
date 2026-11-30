import datetime as dt
import importlib.util
import json
from pathlib import Path
import sys

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))
from monitoring_state import merge
from status_correctness import correctness_block
import uptime_probe

NOW = "2026-11-30T12:00:00+00:00"


def test_availability_does_not_refresh_or_clear_correctness(tmp_path):
    old = {"fetched_at": "2026-11-28T12:00:00+00:00", "report_detection_ok": False,
           "degraded": ["/chain/token-report regression"]}
    state = merge(old, {"availability": {"endpoints": {}, "degraded": []}}, NOW)
    assert state["correctness_checked_at"] == old["fetched_at"]
    assert state["report_detection_ok"] is False
    assert state["alert"] and state["correctness_stale"]
    path = tmp_path / "sensor.json"
    path.write_text(json.dumps(state))
    block = correctness_block(path, dt.datetime.fromisoformat(NOW))
    assert block["fresh"] is False
    assert block["checks"]["/chain/token-report"]["status"] == "inconclusive"
    assert block["checks"]["/chain/token-report"]["unresolved_regression"]


def test_inconclusive_does_not_resolve_failure_but_pass_does():
    old = {"fetched_at": NOW, "report_detection_ok": False}
    state = merge(old, {"correctness": {"report_detection_ok": None}}, NOW)
    assert "report_detection_ok" in state["unresolved_regressions"]
    state = merge(state, {"correctness": {"report_detection_ok": True}}, NOW)
    assert not state["unresolved_regressions"]
    assert not state["alert"]


def test_partial_correctness_is_not_all_passing(tmp_path):
    path = tmp_path / "sensor.json"
    path.write_text(json.dumps({"schema_version": "split-probes-v1", "correctness_checked_at": NOW,
                                "prices_detection_ok": True}))
    block = correctness_block(path, dt.datetime.fromisoformat(NOW))
    assert block["fresh"] and not block["all_passing"]


def test_dashboard_correctness_stale_missing_and_unresolved(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("dashboard_probe_test", SCRIPTS.parent / "ops/control-center/state_builder.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    monkeypatch.setattr(module, "CHAIN_DIR", tmp_path)
    monkeypatch.setattr(module, "idle_status", lambda *args: {"ok": True, "why": "test idle", "rotating": True, "status": "idle"})
    path = tmp_path / "sensor.json"
    cfg = {"name": "money", "is_x402": True, "uptime_sensor": path}
    def gate(state):
        path.write_text(json.dumps(state))
        return module.health({}, {}, {}, cfg)["gate"]["ok"]
    from status_correctness import CORRECTNESS_GUARDS
    state = {key: True for key, _ in CORRECTNESS_GUARDS.values()}
    state.update(schema_version="split-probes-v1", correctness_checked_at=dt.datetime.now(dt.timezone.utc).isoformat())
    assert gate(state) is True
    assert gate({**state, "correctness_checked_at": "2020-01-01T00:00:00Z"}) is None
    assert gate({**state, "correctness_checked_at": None}) is None
    assert gate({**state, "unresolved_regressions": ["prices_detection_ok"]}) is False
    assert gate({}) is None


def test_daily_freshness_uses_correctness_timestamp(tmp_path):
    path = tmp_path / "sensor.json"
    state = merge({}, {"correctness": {"prices_detection_ok": True}}, "2026-11-29T12:00:00+00:00")
    state = merge(state, {"availability": {"degraded": []}}, NOW)
    path.write_text(json.dumps(state))
    assert correctness_block(path, dt.datetime.fromisoformat(NOW))["fresh"]
    later = dt.datetime.fromisoformat(NOW) + dt.timedelta(hours=3)
    assert not correctness_block(path, later)["fresh"]


def test_availability_only_makes_eight_requests(tmp_path, monkeypatch):
    calls = []
    class Response:
        status = 200
        def read(self): return b'{}'
    monkeypatch.setattr(uptime_probe.urllib.request, "urlopen", lambda r, **kw: (calls.append(r.full_url) or Response()))
    monkeypatch.setattr(uptime_probe, "LOG", str(tmp_path / "samples.jsonl"))
    result = uptime_probe.availability(NOW)
    assert len(calls) == 8
    assert len(result["endpoints"]) == 8
    assert all("/preview" in u for u in calls)


def test_correctness_has_no_availability_log_dependency(monkeypatch):
    class Response:
        def read(self): return b'{}'
    monkeypatch.setattr(uptime_probe.urllib.request, "urlopen", lambda *a, **kw: Response())
    result = uptime_probe.correctness(NOW)
    assert "scan_detection_ok" in result
    assert "pm_markets_detection_ok" in result
    assert "endpoints" not in result

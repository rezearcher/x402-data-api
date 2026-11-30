"""No network or live sensor writes; exercise failure observations end to end."""
import datetime as dt
import importlib.util
import json
from pathlib import Path
import sys
import subprocess

import pytest

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))
spec = importlib.util.spec_from_file_location("fiat_oracle_under_test", SCRIPTS / "fiat_revenue_oracle.py")
oracle = importlib.util.module_from_spec(spec)
spec.loader.exec_module(oracle)


def payload():
    return {"as_of": dt.datetime.now(dt.timezone.utc).isoformat(), "fiat": {
        "total_gross_usd": 3.5,
        "checkout_paid": {"count": 1, "gross_usd": 2.0},
        "invoice_paid": {"count": 1, "gross_usd": 1.5},
    }}


def test_isolated_cron_import():
    check = subprocess.run([sys.executable, "-I", "-c",
                            "import runpy,sys; runpy.run_path(sys.argv[1], run_name='cron_import_check')",
                            str(SCRIPTS / "fiat_revenue_oracle.py")], capture_output=True, text=True)
    assert check.returncode == 0, check.stderr


def run(monkeypatch, tmp_path, body):
    class Response:
        status = 200
        def __enter__(self): return self
        def __exit__(self, *args): return False
        def read(self): return json.dumps(body).encode()
    calls = []
    def request(req, **kwargs):
        calls.append(req.full_url)
        return Response()
    monkeypatch.setattr(oracle.urllib.request, "urlopen", request)
    monkeypatch.setattr(oracle, "OUT", str(tmp_path / "fiat.json"))
    monkeypatch.setattr(oracle, "BACKOFF_S", 0)
    result = oracle.main()
    assert all(url == oracle.METRICS_BASE for url in calls)
    return result, json.loads((tmp_path / "fiat.json").read_text())


def test_valid_snapshot_and_real_zero(monkeypatch, tmp_path):
    p = payload()
    rc, out = run(monkeypatch, tmp_path, p)
    assert rc == 0 and out["total_gross_usd"] == 3.5
    assert out["source_as_of"] == p["as_of"] and out["repeat_dollar"] is True
    p["fiat"] = {"total_gross_usd": 0, "checkout_paid": {"count": 0, "gross_usd": 0},
                 "invoice_paid": {"count": 0, "gross_usd": 0}}
    rc, out = run(monkeypatch, tmp_path, p)
    assert rc == 0 and out["total_gross_usd"] == 0 and out["repeat_dollar"] is False


@pytest.mark.parametrize("case", ["stale", "missing_time", "degraded", "missing_total", "nan", "negative", "bad_count", "empty"])
def test_failed_observation_is_unknown(monkeypatch, tmp_path, case):
    p = payload()
    if case == "stale": p["as_of"] = "2020-01-01T00:00:00Z"
    elif case == "missing_time": del p["as_of"]
    elif case == "degraded": p["degraded"] = True
    elif case == "missing_total": del p["fiat"]["total_gross_usd"]
    elif case == "nan": p["fiat"]["total_gross_usd"] = float("nan")
    elif case == "negative": p["fiat"]["total_gross_usd"] = -1
    elif case == "bad_count": p["fiat"]["invoice_paid"]["count"] = True
    elif case == "empty": p["fiat"] = {}
    rc, out = run(monkeypatch, tmp_path, p)
    assert rc == 1 and out["status"] == "read-failed"
    assert out["total_gross_usd"] is None and out["source_as_of"] is None
    assert out["checkout_paid"]["gross_usd"] is None
    assert out["invoice_paid"]["count"] is None and out["repeat_dollar"] is None

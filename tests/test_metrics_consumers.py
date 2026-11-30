"""Verify unknown fiat survives into the dashboard and budget math is scoped."""
import importlib.util
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_dashboard_unknown_is_not_zero(tmp_path):
    builder = load(ROOT / "ops/control-center/state_builder.py")
    cfg = {"revdir": tmp_path, "is_x402": True}
    assert builder.revenue(cfg)["line_b_fiat_usd"] is None
    for body in ({"status": "read-failed", "total_gross_usd": 0},
                 {"status": "read-failed", "total_gross_usd": None},
                 {"status": "ok"}):
        (tmp_path / "fiat_latest.json").write_text(json.dumps(body))
        assert builder.revenue(cfg)["line_b_fiat_usd"] is None
    (tmp_path / "fiat_latest.json").write_text(json.dumps({"status": "ok", "total_gross_usd": 0}))
    assert builder.revenue(cfg)["line_b_fiat_usd"] == 0


def test_budget_scales_by_location_and_extra_misses():
    budget = load(ROOT / "scripts/do_budget_check.py")
    assert budget.rows_per_day(6673, 3600, 1) == 160152
    assert budget.rows_per_day(6673, 3600, 40) > budget.BUDGET
    assert budget.rows_per_day(6673, 3600, 1, 10) == 160152 + 66730
    assert budget.rows_per_day(100000, 3600, 1) == 24 * budget.SCAN_CAP

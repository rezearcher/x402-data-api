"""Read the launch calendar through the scheduler's own implementation."""
import importlib.util
from pathlib import Path


def opening(manifest, now=None):
    path = Path.home() / '.hermes/scripts/chain_schedule.py'
    spec = importlib.util.spec_from_file_location('dashboard_chain_schedule', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.calendar_opening(manifest, now)

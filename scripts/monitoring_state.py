"""Merge independently scheduled probe evidence without refreshing old checks."""
import datetime as dt
import json
import os
from pathlib import Path

CORRECTNESS_MAX_AGE = 26 * 3600


def merge(previous, updates, now):
    state = dict(previous)
    # Preserve the actual timestamp of legacy evidence on the first split run.
    state.setdefault("correctness_checked_at", previous.get("fetched_at"))
    state.setdefault("availability_checked_at", previous.get("fetched_at"))
    state.setdefault("correctness_degraded", previous.get("degraded", []))
    state.setdefault("availability_degraded", [])
    unresolved = set(previous.get("unresolved_regressions", []))
    unresolved.update(k for k, v in previous.items() if k.endswith("_detection_ok") and v is False)
    for mode, result in updates.items():
        state[mode + "_checked_at"] = now
        state[mode + "_degraded"] = result.get("degraded", [])
        for key, value in result.items():
            if key != "degraded":
                state[key] = value
                if key.endswith("_detection_ok"):
                    if value is True:
                        unresolved.discard(key)
                    elif value is False:
                        unresolved.add(key)
    state["unresolved_regressions"] = sorted(unresolved)
    state["fetched_at"] = now  # Publication time, not correctness evidence time.
    state["schema_version"] = "split-probes-v1"
    state["cadence"] = {"availability_seconds": 3600, "correctness_seconds": 86400}
    state["degraded"] = state["availability_degraded"] + state["correctness_degraded"]
    if unresolved:
        state["degraded"].append("Unresolved correctness regression: " + ", ".join(sorted(unresolved)))
    try:
        age = (dt.datetime.fromisoformat(now.replace("Z", "+00:00")) -
               dt.datetime.fromisoformat(state["correctness_checked_at"].replace("Z", "+00:00"))).total_seconds()
        state["correctness_stale"] = not 0 <= age <= CORRECTNESS_MAX_AGE
    except (ValueError, TypeError, AttributeError):
        state["correctness_stale"] = True
    state["alert"] = bool(state["degraded"]) or state["correctness_stale"]
    state["status"] = "warn" if state["alert"] else "ok"
    state["summary"] = (f"Hourly availability; daily/post-deploy correctness; "
                        f"correctness_checked_at={state['correctness_checked_at']}" +
                        (" | " + "; ".join(state["degraded"]) if state["degraded"] else "") +
                        (" | correctness overdue or unknown" if state["correctness_stale"] else ""))
    return state


def publish(path, updates, now):
    path = Path(path)
    try:
        previous = json.loads(path.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        previous = {}
    state = merge(previous, updates, now)
    temporary = path.with_name(path.name + f".{os.getpid()}.tmp")
    temporary.write_text(json.dumps(state, indent=2) + "\n")
    os.replace(temporary, path)
    return state

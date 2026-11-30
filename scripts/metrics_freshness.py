"""Freshness contract for the public aggregate; cache bypass is not a contract."""
import datetime as dt

MAX_AGE_SECONDS = 3900  # One-hour cache plus five minutes of transport/clock tolerance.


def check_metrics_snapshot(doc, now=None):
    if doc.get("degraded") is True:
        return "unavailable:degraded"
    try:
        stamp = dt.datetime.fromisoformat(doc["as_of"].replace("Z", "+00:00"))
        if stamp.tzinfo is None:
            raise ValueError("timezone missing")
        age = ((now or dt.datetime.now(dt.timezone.utc)) - stamp).total_seconds()
        if not -5 <= age <= MAX_AGE_SECONDS:
            return "unavailable:stale_snapshot"
    except (KeyError, TypeError, ValueError, AttributeError):
        return "unavailable:missing_snapshot_time"
    return "ok"

#!/usr/bin/env python3
"""Line-B fiat (Stripe) settled-revenue oracle.

Reads the public /metrics `fiat` block (minted by src/usage.ts getFiatMetrics,
fed by the /stripe/webhook settlement recorder) and writes a durable, loop-
readable mirror at ~/.hermes/data/x402-revenue/fiat_latest.json — the Line-B
twin of Line A's latest.json. The money loop / verify_goal reads this to know
whether a real fiat subscription dollar (and the REPEAT dollar = an
invoice.paid renewal) has settled, instead of being structurally blind to every
Stripe payment (which the webhook previously only console.logged, ephemerally).

Claims law (mirrors latest.json): status='ok' ONLY on a clean HTTP 200 + parse
with a fresh, valid fiat block present. Any error -> status='read-failed' and
unknown amounts (a read failure is not a revenue signal).
Never fabricate 'ok'.

Cron (daily, offset from the Line A sensor and uptime probe):
    25 6 * * *  cd <repo> && python3 scripts/fiat_revenue_oracle.py
/metrics is edge-cached up to 1h; a daily poll tolerates that staleness fine.
"""
import json
import os
import time
import urllib.request
import urllib.error
import datetime
import math
from pathlib import Path
import sys

METRICS_BASE = "https://x402-data-api.sigrunner.workers.dev/metrics"
OUT = os.path.expanduser("~/.hermes/data/x402-revenue/fiat_latest.json")

# Use the bounded public snapshot and validate its timestamp; never force scans.
# Cron invokes this with python -I, which omits the script directory from sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from metrics_freshness import check_metrics_snapshot

def _fresh_url():
    return METRICS_BASE

# /metrics intermittently 500s under the CF free-tier DO-budget degraded read
# (observed 2026-10-23). A once-daily poll that lands on a blip would mask real
# revenue, so retry a few times before honestly reporting read-failed.
RETRIES = 4
BACKOFF_S = 3


def _event(block, key):
    e = block[key]
    count, gross = e["count"], e["gross_usd"]
    if type(count) is not int or count < 0:
        raise ValueError("invalid settlement count")
    return {"count": count, "gross_usd": _amount(gross)}


def _amount(value):
    if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
        raise ValueError("invalid gross revenue amount")
    return float(value)


def main() -> int:
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f") + "Z"
    status = "read-failed"
    fiat = {}
    checkout = invoice = {"count": None, "gross_usd": None}
    total = None
    note = ""
    for attempt in range(1, RETRIES + 1):
        try:
            req = urllib.request.Request(_fresh_url(), headers={"User-Agent": "greyridge-fiat-oracle/1"})
            with urllib.request.urlopen(req, timeout=25) as r:
                code = r.status
                body = json.loads(r.read())
            if code == 200 and isinstance(body.get("fiat"), dict) and check_metrics_snapshot(body) == "ok":
                fiat = body["fiat"]
                # Validate inside the retry boundary. Malformed data must never
                # become an apparently successful zero-dollar observation.
                candidate_checkout = _event(fiat, "checkout_paid")
                candidate_invoice = _event(fiat, "invoice_paid")
                candidate_total = _amount(fiat["total_gross_usd"])
                checkout, invoice, total = candidate_checkout, candidate_invoice, candidate_total
                status = "ok"
                note = f"attempt={attempt}"
                break
            note = f"http={code} fiat_block_present={isinstance(body.get('fiat'), dict)}"
        except urllib.error.HTTPError as e:
            note = f"HTTPError {e.code} (attempt {attempt})"
        except Exception as e:  # noqa: BLE001 — any failure is a read-failed, never a $0 claim
            note = f"{type(e).__name__}: {e} (attempt {attempt})"
        if attempt < RETRIES:
            time.sleep(BACKOFF_S)

    out = {
        "fetched_at": now,
        "status": status,  # 'ok' only on a clean read; else 'read-failed'
        "source": METRICS_BASE,
        "total_gross_usd": float(total or 0.0) if status == "ok" else None,
        "source_as_of": body.get("as_of") if status == "ok" else None,
        "checkout_paid": checkout,
        "invoice_paid": invoice,
        # The REPEAT dollar = a recurring renewal settled. checkout_paid alone is
        # a one-time signup; a true repeat requires an invoice.paid.
        "repeat_dollar": invoice["count"] > 0 if status == "ok" else None,
        "note": note,
    }

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    temporary = OUT + f".{os.getpid()}.tmp"
    with open(temporary, "w") as f:
        json.dump(out, f, indent=2)
    os.replace(temporary, OUT)
    print(json.dumps(out, indent=2))
    return 0 if status == "ok" else 1


if __name__ == "__main__":
    raise SystemExit(main())

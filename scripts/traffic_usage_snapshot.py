#!/usr/bin/env python3
"""Read-only Cloudflare usage evidence for staged before/after comparisons.

Uses the existing credential resolver when no token is supplied in the process
environment. Never prints credentials. Analytics are operational usage, not
customer counts or proof of revenue, and adaptive datasets may be sampled.
"""
import argparse
import datetime as dt
import json
import os
from pathlib import Path
import sys
import urllib.request

ACCOUNT = "9b5a408f758c052fd9ab99f5d0f32bea"
QUERY = """query Usage($account: string!, $start: Time!, $end: Time!) {
 viewer { accounts(filter:{accountTag:$account}) {
  workersInvocationsAdaptive(limit:1000,filter:{datetime_geq:$start,datetime_lt:$end}) {
   dimensions{scriptName status} sum{requests errors subrequests}
   quantiles{cpuTimeP50 cpuTimeP99}
  }
  durableObjectsPeriodicGroups(limit:1000,filter:{datetime_geq:$start,datetime_lt:$end}) {
   dimensions{namespaceId} sum{rowsRead rowsWritten cpuTime subrequests}
  }
  durableObjectsInvocationsAdaptiveGroups(limit:1000,filter:{datetime_geq:$start,datetime_lt:$end}) {
   dimensions{namespaceId} sum{requests}
  }
  kvOperationsAdaptiveGroups(limit:1000,filter:{datetime_geq:$start,datetime_lt:$end}) {
   dimensions{namespaceId actionType result} sum{requests}
  }
 }}
}"""


def token():
    value = os.environ.get("CLOUDFLARE_API_TOKEN") or os.environ.get("CF_WORKERS_TOKEN")
    if value:
        return value
    sys.path.insert(0, str(Path.home() / ".hermes/scripts"))
    from secret_resolve import resolve
    result = resolve("CF_WORKERS_TOKEN", op_refs=["op://Division/CF_WORKERS_TOKEN/credential"])
    if not result:
        raise RuntimeError(result.error("CF_WORKERS_TOKEN"))
    return result.value


def summarize(data):
    if data.get("errors"):
        return None
    accounts = ((data.get("data") or {}).get("viewer") or {}).get("accounts")
    if not accounts or len(accounts) != 1:
        return None
    account = accounts[0]
    expected = ["workersInvocationsAdaptive", "durableObjectsPeriodicGroups",
                "durableObjectsInvocationsAdaptiveGroups", "kvOperationsAdaptiveGroups"]
    if any(not isinstance(account.get(key), list) or len(account[key]) >= 1000 for key in expected):
        return None
    workers = account[expected[0]]
    own = [r for r in workers if r["dimensions"]["scriptName"] == "x402-data-api"]
    totals = lambda rows, keys: {k: sum(r["sum"][k] for r in rows) for k in keys}
    return {
        "account_workers": totals(workers, ["requests", "errors", "subrequests"]),
        "x402_worker": totals(own, ["requests", "errors", "subrequests"]) if own else None,
        "x402_by_status": {r["dimensions"]["status"]: r["sum"] for r in own},
        "account_durable_objects": totals(account[expected[1]], ["rowsRead", "rowsWritten"]),
        "account_do_requests": totals(account[expected[2]], ["requests"]),
        "account_kv_by_action": {action: sum(r["sum"]["requests"] for r in account[expected[3]]
                                                if r["dimensions"]["actionType"] == action)
                                 for action in sorted({r["dimensions"]["actionType"] for r in account[expected[3]]})},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", help="inclusive UTC ISO timestamp; default previous UTC midnight")
    parser.add_argument("--end", help="exclusive UTC ISO timestamp; default current UTC midnight")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    midnight = dt.datetime.now(dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    start = args.start or (midnight - dt.timedelta(days=1)).isoformat()
    end = args.end or midnight.isoformat()
    try:
        begin, finish = [dt.datetime.fromisoformat(s.replace("Z", "+00:00")) for s in [start, end]]
        if begin.tzinfo is None or finish.tzinfo is None or not dt.timedelta(0) < finish - begin <= dt.timedelta(days=7):
            raise ValueError("use timezone-qualified bounds spanning at most seven days")
    except ValueError as e:
        parser.error(str(e))
    payload = {"query": QUERY, "variables": {"account": ACCOUNT, "start": start, "end": end}}
    request = urllib.request.Request("https://api.cloudflare.com/client/v4/graphql", data=json.dumps(payload).encode(),
                                     headers={"Authorization": "Bearer " + token(), "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        data = json.load(response)
    summary = summarize(data)
    evidence = {"source": "Cloudflare GraphQL Analytics", "start_inclusive": start, "end_exclusive": end,
                "collected_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                "status": "ok" if summary is not None else "unavailable_or_incomplete",
                "caveat": "Operational analytics; adaptive datasets may be sampled. Counts include probes and are not customer revenue. Account totals include other projects.",
                "summary": summary, "response": data}
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(evidence, indent=2) + "\n")
    print(json.dumps({k:v for k,v in evidence.items() if k != "response"}, indent=2))
    if summary is None:
        print(json.dumps({"errors": data.get("errors")}), file=sys.stderr)
    return 0 if summary is not None else 1


if __name__ == "__main__":
    raise SystemExit(main())

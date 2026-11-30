#!/usr/bin/env python3
"""Scenario estimate for /metrics TrafficLog row reads, not a quota guarantee.

Cache API contents are local to each Cloudflare location. Cold starts, eviction,
simultaneous misses, aliases and other readers add work. This excludes Worker
requests, counter storage, writes, and the rest of the account's usage.
Supply measured traffic/location inputs; never infer a global bound from TTL.
"""
import argparse
import math

BUDGET = 5_000_000      # CF free-tier rows_read/day
SCAN_CAP = 50_000       # TrafficLog.SCAN_CAP — max rows a single read touches
SECONDS_PER_DAY = 86_400


def rows_per_day(p30: int, ttl: int, locations: int, extra_misses: int = 0) -> int:
    if p30 < 0 or ttl <= 0 or locations <= 0 or extra_misses < 0:
        raise ValueError("nonnegative rows/extra misses and positive TTL/locations required")
    misses = math.ceil(SECONDS_PER_DAY / ttl) * locations + extra_misses
    return misses * min(p30, SCAN_CAP)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--p30", type=int, required=True,
                    help="measured PAID rows in the trailing 30d window")
    ap.add_argument("--ttl", type=int, default=3600,
                    help="edge-cache TTL in seconds for /metrics (current prod: 3600)")
    ap.add_argument("--locations", type=int, required=True, help="active cache locations in scenario")
    ap.add_argument("--extra-misses", type=int, default=0, help="cold/evicted/concurrent/alias misses")
    args = ap.parse_args()
    if args.p30 < 0 or args.ttl <= 0 or args.locations <= 0 or args.extra_misses < 0:
        ap.error("invalid scenario: rows/extra misses nonnegative; TTL/locations positive")
    print("SCENARIO ONLY: excludes other account usage; no global cache bound.")
    print(f"locations={args.locations} extra_misses={args.extra_misses}")

    print(f"BUDGET={BUDGET:,} rows_read/day  SCAN_CAP={SCAN_CAP:,}  P30={args.p30:,}\n")
    chosen_over = False
    for ttl in sorted({60, 900, 3600, args.ttl}):
        reads = rows_per_day(args.p30, ttl, args.locations, args.extra_misses)
        pct = 100 * reads / BUDGET
        flag = "OVER" if reads > BUDGET else "ok"
        marker = "  <-- selected scenario" if ttl == args.ttl else ""
        print(f"TTL={ttl:>5}s  misses/day={math.ceil(SECONDS_PER_DAY / ttl) * args.locations + args.extra_misses:>5}  "
              f"rows_read/day={reads:>12,}  = {pct:6.1f}% [{flag}]{marker}")
        if ttl == args.ttl and reads > BUDGET:
            chosen_over = True

    print()
    if chosen_over:
        print(f"OVER allocation in this scenario at TTL={args.ttl}s. Verify actual account usage.")
        return 1
    print(f"WITHIN allocation in this scenario at TTL={args.ttl}s; not an account-wide quota guarantee.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

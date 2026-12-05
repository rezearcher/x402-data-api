# Measured status (auto-generated 2026-12-05T12:20Z)

Source: `data/uptime_samples.jsonl`, 90504 samples from 2026-10-19T22:06:27.945628Z to 2026-12-05T12:00:01.549827+00:00, produced by `scripts/uptime_probe.py` hitting each free `/preview` path. Window is short; treat as a measurement, not an SLA.

| endpoint | samples | success | p50 ms | p95 ms |
|---|---|---|---|---|
| /chain/gas-price/preview | 12026 | 99.7% | 286 | 3255 |
| /chain/token-report/preview | 12026 | 98.7% | 2751 | 5298 |
| /chain/token-security/preview | 12026 | 98.3% | 1407 | 4172 |
| /crypto/funding/preview | 9364 | 94.7% | 3107 | 4083 |
| /crypto/prices/preview | 12026 | 99.6% | 294 | 973 |
| /defi/yields/preview | 9364 | 91.5% | 442 | 858 |
| /gate/swap/preview | 12026 | 97.0% | 2842 | 5597 |
| /scan/mcp/preview | 11646 | 99.1% | 170 | 742 |

## Data correctness (canary probes)

Method: canary probes with proven negative controls (scripts/uptime_probe.py + canary_predicates.py); availability (HTTP 200) is NOT correctness. Point-in-time measurement, not an SLA. 'inconclusive' = the probe could not conclude (degrade-open), not a failure. Last checked: 2026-12-05T12:10:02.002996+00:00 (fresh: True).

| route | correctness | guards |
|---|---|---|
| /defi/yields | passing | Returns real numeric APY/TVL rows (not an empty 200 from an upstream geo-block) |
| /crypto/prices | passing | Returns a live non-null USD price (guards the hollow-200 geo-block footgun) |
| /crypto/funding | passing | Multi-venue funding rows stay numeric when a venue geo-blocks to null |
| /defi/yield-entry-verdict | passing | Entry verdict keeps its APY/prediction substance, not a hollow label |
| /pm/markets | passing | Markets stay tradeable — numeric outcomePrices in [0,1], clobTokenIds present (no hollow-200 or cents-normalization bug) |
| /gate/swap | passing | A structural honeypot still blocks and a known-good token still passes (no false-SAFE) |
| /chain/token-report | passing | Honeypot screens AVOID, good token screens SAFE, DEX tax reads clean |
| /chain/token-security | passing | Metadata/sim decode correct on a known-good token (no fabricated risk) |
| /scan/mcp | passing | A poisoned MCP canary is still flagged (prompt-injection detection not regressed) |

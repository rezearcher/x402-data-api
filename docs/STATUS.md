# Measured status (auto-generated 2026-11-30T05:11Z)

Source: `data/uptime_samples.jsonl`, 89488 samples from 2026-10-19T22:06:27.945628Z to 2026-11-30T05:00:02.018283+00:00, produced by `scripts/uptime_probe.py` hitting each free `/preview` path. Window is short; treat as a measurement, not an SLA.

| endpoint | samples | success | p50 ms | p95 ms |
|---|---|---|---|---|
| /chain/gas-price/preview | 11899 | 99.7% | 285 | 3240 |
| /chain/token-report/preview | 11899 | 98.7% | 2723 | 5240 |
| /chain/token-security/preview | 11899 | 98.3% | 1398 | 4127 |
| /crypto/funding/preview | 9237 | 94.6% | 3114 | 4088 |
| /crypto/prices/preview | 11899 | 99.6% | 291 | 969 |
| /defi/yields/preview | 9237 | 91.4% | 442 | 858 |
| /gate/swap/preview | 11899 | 97.0% | 2813 | 5523 |
| /scan/mcp/preview | 11519 | 99.1% | 170 | 744 |

## Data correctness (canary probes)

Method: canary probes with proven negative controls (scripts/uptime_probe.py + canary_predicates.py); availability (HTTP 200) is NOT correctness. Point-in-time measurement, not an SLA. 'inconclusive' = the probe could not conclude (degrade-open), not a failure. Last checked: 2026-11-30T05:09:48.016489+00:00 (fresh: True).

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

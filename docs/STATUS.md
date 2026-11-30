# Measured status (auto-generated 2026-11-30T12:20Z)

Source: `data/uptime_samples.jsonl`, 89544 samples from 2026-10-19T22:06:27.945628Z to 2026-11-30T12:00:01.527954+00:00, produced by `scripts/uptime_probe.py` hitting each free `/preview` path. Window is short; treat as a measurement, not an SLA.

| endpoint | samples | success | p50 ms | p95 ms |
|---|---|---|---|---|
| /chain/gas-price/preview | 11906 | 99.7% | 285 | 3241 |
| /chain/token-report/preview | 11906 | 98.7% | 2725 | 5240 |
| /chain/token-security/preview | 11906 | 98.3% | 1398 | 4129 |
| /crypto/funding/preview | 9244 | 94.6% | 3113 | 4088 |
| /crypto/prices/preview | 11906 | 99.6% | 291 | 970 |
| /defi/yields/preview | 9244 | 91.4% | 442 | 858 |
| /gate/swap/preview | 11906 | 97.0% | 2814 | 5523 |
| /scan/mcp/preview | 11526 | 99.1% | 170 | 744 |

## Data correctness (canary probes)

Method: canary probes with proven negative controls (scripts/uptime_probe.py + canary_predicates.py); availability (HTTP 200) is NOT correctness. Point-in-time measurement, not an SLA. 'inconclusive' = the probe could not conclude (degrade-open), not a failure. Last checked: 2026-11-30T12:10:01.338054+00:00 (fresh: True).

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

# Measured status (auto-generated 2026-12-10T12:20Z)

Source: `data/uptime_samples.jsonl`, 91464 samples from 2026-10-19T22:06:27.945628Z to 2026-12-10T12:00:01.069563+00:00, produced by `scripts/uptime_probe.py` hitting each free `/preview` path. Window is short; treat as a measurement, not an SLA.

| endpoint | samples | success | p50 ms | p95 ms |
|---|---|---|---|---|
| /chain/gas-price/preview | 12146 | 99.7% | 286 | 3261 |
| /chain/token-report/preview | 12146 | 98.7% | 2782 | 5330 |
| /chain/token-security/preview | 12146 | 98.3% | 1414 | 4188 |
| /crypto/funding/preview | 9484 | 94.7% | 3098 | 4076 |
| /crypto/prices/preview | 12146 | 99.6% | 295 | 973 |
| /defi/yields/preview | 9484 | 91.6% | 442 | 858 |
| /gate/swap/preview | 12146 | 97.0% | 2873 | 5617 |
| /scan/mcp/preview | 11766 | 99.2% | 170 | 739 |

## Data correctness (canary probes)

Method: canary probes with proven negative controls (scripts/uptime_probe.py + canary_predicates.py); availability (HTTP 200) is NOT correctness. Point-in-time measurement, not an SLA. 'inconclusive' = the probe could not conclude (degrade-open), not a failure. Last checked: 2026-12-10T12:10:01.121523+00:00 (fresh: True).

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

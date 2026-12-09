# Measured status (auto-generated 2026-12-09T12:20Z)

Source: `data/uptime_samples.jsonl`, 91272 samples from 2026-10-19T22:06:27.945628Z to 2026-12-09T12:00:01.575087+00:00, produced by `scripts/uptime_probe.py` hitting each free `/preview` path. Window is short; treat as a measurement, not an SLA.

| endpoint | samples | success | p50 ms | p95 ms |
|---|---|---|---|---|
| /chain/gas-price/preview | 12122 | 99.7% | 286 | 3259 |
| /chain/token-report/preview | 12122 | 98.7% | 2776 | 5320 |
| /chain/token-security/preview | 12122 | 98.3% | 1412 | 4185 |
| /crypto/funding/preview | 9460 | 94.7% | 3099 | 4077 |
| /crypto/prices/preview | 12122 | 99.6% | 295 | 973 |
| /defi/yields/preview | 9460 | 91.6% | 442 | 858 |
| /gate/swap/preview | 12122 | 97.0% | 2867 | 5605 |
| /scan/mcp/preview | 11742 | 99.2% | 170 | 739 |

## Data correctness (canary probes)

Method: canary probes with proven negative controls (scripts/uptime_probe.py + canary_predicates.py); availability (HTTP 200) is NOT correctness. Point-in-time measurement, not an SLA. 'inconclusive' = the probe could not conclude (degrade-open), not a failure. Last checked: 2026-12-09T12:10:01.425943+00:00 (fresh: True).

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

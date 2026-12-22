# Measured status (auto-generated 2026-12-22T12:20Z)

Source: `data/uptime_samples.jsonl`, 93768 samples from 2026-10-19T22:06:27.945628Z to 2026-12-22T12:00:01.740184+00:00, produced by `scripts/uptime_probe.py` hitting each free `/preview` path. Window is short; treat as a measurement, not an SLA.

| endpoint | samples | success | p50 ms | p95 ms |
|---|---|---|---|---|
| /chain/gas-price/preview | 12434 | 99.7% | 285 | 3268 |
| /chain/token-report/preview | 12434 | 98.7% | 2862 | 5372 |
| /chain/token-security/preview | 12434 | 98.3% | 1426 | 4221 |
| /crypto/funding/preview | 9772 | 94.8% | 3081 | 4067 |
| /crypto/prices/preview | 12434 | 99.6% | 300 | 976 |
| /defi/yields/preview | 9772 | 91.9% | 442 | 850 |
| /gate/swap/preview | 12434 | 97.1% | 2973 | 5726 |
| /scan/mcp/preview | 12054 | 99.2% | 168 | 730 |

## Data correctness (canary probes)

Method: canary probes with proven negative controls (scripts/uptime_probe.py + canary_predicates.py); availability (HTTP 200) is NOT correctness. Point-in-time measurement, not an SLA. 'inconclusive' = the probe could not conclude (degrade-open), not a failure. Last checked: 2026-12-22T12:10:01.507241+00:00 (fresh: True).

| route | correctness | guards |
|---|---|---|
| /defi/yields | passing | Returns real numeric APY/TVL rows (not an empty 200 from an upstream geo-block) |
| /crypto/prices | passing | Returns a live non-null USD price (guards the hollow-200 geo-block footgun) |
| /crypto/funding | passing | Multi-venue funding rows stay numeric when a venue geo-blocks to null |
| /defi/yield-entry-verdict | passing | Entry verdict keeps its APY/prediction substance, not a hollow label |
| /pm/markets | passing | Markets stay tradeable — numeric outcomePrices in [0,1], clobTokenIds present (no hollow-200 or cents-normalization bug) |
| /gate/swap | regressed | A structural honeypot still blocks and a known-good token still passes (no false-SAFE) |
| /chain/token-report | passing | Honeypot screens AVOID, good token screens SAFE, DEX tax reads clean |
| /chain/token-security | passing | Metadata/sim decode correct on a known-good token (no fabricated risk) |
| /scan/mcp | passing | A poisoned MCP canary is still flagged (prompt-injection detection not regressed) |

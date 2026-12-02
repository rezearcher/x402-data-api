# Measured status (auto-generated 2026-12-02T12:20Z)

Source: `data/uptime_samples.jsonl`, 89928 samples from 2026-10-19T22:06:27.945628Z to 2026-12-02T12:00:01.263492+00:00, produced by `scripts/uptime_probe.py` hitting each free `/preview` path. Window is short; treat as a measurement, not an SLA.

| endpoint | samples | success | p50 ms | p95 ms |
|---|---|---|---|---|
| /chain/gas-price/preview | 11954 | 99.7% | 286 | 3246 |
| /chain/token-report/preview | 11954 | 98.7% | 2735 | 5272 |
| /chain/token-security/preview | 11954 | 98.3% | 1404 | 4144 |
| /crypto/funding/preview | 9292 | 94.6% | 3111 | 4085 |
| /crypto/prices/preview | 11954 | 99.6% | 292 | 971 |
| /defi/yields/preview | 9292 | 91.5% | 442 | 858 |
| /gate/swap/preview | 11954 | 97.0% | 2828 | 5561 |
| /scan/mcp/preview | 11574 | 99.1% | 170 | 742 |

## Data correctness (canary probes)

Method: canary probes with proven negative controls (scripts/uptime_probe.py + canary_predicates.py); availability (HTTP 200) is NOT correctness. Point-in-time measurement, not an SLA. 'inconclusive' = the probe could not conclude (degrade-open), not a failure. Last checked: 2026-12-02T12:10:01.754756+00:00 (fresh: True).

| route | correctness | guards |
|---|---|---|
| /defi/yields | passing | Returns real numeric APY/TVL rows (not an empty 200 from an upstream geo-block) |
| /crypto/prices | passing | Returns a live non-null USD price (guards the hollow-200 geo-block footgun) |
| /crypto/funding | passing | Multi-venue funding rows stay numeric when a venue geo-blocks to null |
| /defi/yield-entry-verdict | passing | Entry verdict keeps its APY/prediction substance, not a hollow label |
| /pm/markets | passing | Markets stay tradeable — numeric outcomePrices in [0,1], clobTokenIds present (no hollow-200 or cents-normalization bug) |
| /gate/swap | passing | A structural honeypot still blocks and a known-good token still passes (no false-SAFE) |
| /chain/token-report | inconclusive | Honeypot screens AVOID, good token screens SAFE, DEX tax reads clean |
| /chain/token-security | passing | Metadata/sim decode correct on a known-good token (no fabricated risk) |
| /scan/mcp | passing | A poisoned MCP canary is still flagged (prompt-injection detection not regressed) |

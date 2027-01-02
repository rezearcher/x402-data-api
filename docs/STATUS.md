# Measured status (auto-generated 2027-01-02T12:20Z)

Source: `data/uptime_samples.jsonl`, 95880 samples from 2026-10-19T22:06:27.945628Z to 2027-01-02T12:00:01.730069+00:00, produced by `scripts/uptime_probe.py` hitting each free `/preview` path. Window is short; treat as a measurement, not an SLA.

| endpoint | samples | success | p50 ms | p95 ms |
|---|---|---|---|---|
| /chain/gas-price/preview | 12698 | 99.7% | 286 | 3286 |
| /chain/token-report/preview | 12698 | 98.7% | 2961 | 5480 |
| /chain/token-security/preview | 12698 | 98.3% | 1447 | 4252 |
| /crypto/funding/preview | 10036 | 94.9% | 3063 | 4059 |
| /crypto/prices/preview | 12698 | 99.6% | 302 | 977 |
| /defi/yields/preview | 10036 | 92.1% | 442 | 845 |
| /gate/swap/preview | 12698 | 97.1% | 3099 | 5827 |
| /scan/mcp/preview | 12318 | 99.2% | 167 | 724 |

## Data correctness (canary probes)

Method: canary probes with proven negative controls (scripts/uptime_probe.py + canary_predicates.py); availability (HTTP 200) is NOT correctness. Point-in-time measurement, not an SLA. 'inconclusive' = the probe could not conclude (degrade-open), not a failure. Last checked: 2027-01-02T12:10:02.006285+00:00 (fresh: True).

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

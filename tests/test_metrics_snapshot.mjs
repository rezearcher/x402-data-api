import assert from 'node:assert/strict';
import { readUsageSnapshot, metricsCacheKey } from '../src/metrics_snapshot.ts';

const base = 'https://worker.test/metrics';
for (const suffix of ['', '?cb=123', '?oracle=999', '?x=1&cb=234']) {
  assert.equal(metricsCacheKey(base + suffix).url, base);
}
assert.notEqual(metricsCacheKey(base).url, metricsCacheKey('https://other.test/metrics').url);
let reads = 0;
const result = await readUsageSnapshot({
  apply: async () => {},
  snapshot: async () => { reads++; return {}; },
});
assert.equal(reads, 1);
assert.equal(result.total_paid_calls, 0);
assert.equal(result.fiat.total_gross_usd, 0);
assert.ok(result.funnel);
assert.ok(result.badge_impressions);
await assert.rejects(readUsageSnapshot(undefined), /unavailable/);
await assert.rejects(readUsageSnapshot({ snapshot: async () => { throw new Error('quota'); } }), /quota/);
console.log('metrics cache-key isolation, single snapshot, and unavailable-data checks passed');

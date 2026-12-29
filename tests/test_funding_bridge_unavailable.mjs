/**
 * A failed predictedFundings bridge must be reported, never silent.
 *
 *   node tests/test_funding_bridge_unavailable.mjs
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const { fetchPredictedFundings, default: app } = await import('../src/index.ts');

const original = globalThis.fetch;
const good = [['BTC', [['BinPerp', { fundingRate: '0.0001', fundingIntervalHours: 8 }]]]];
let bridge = [];
let bridgeCalls = 0;
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.includes('hyperliquid')) {
    if (JSON.parse(init.body).type === 'predictedFundings') { bridgeCalls++; return bridge.shift()(); }
    return Response.json([{ universe: [{ name: 'BTC' }] },
      [{ funding: '0.0001', premium: '0.1', markPx: '100', oraclePx: '100', openInterest: '100000', dayNtlVlm: '1' }]]);
  }
  return new Response('down', { status: 500 });
};
const run = async (...responses) => { bridge = responses; bridgeCalls = 0; return fetchPredictedFundings(0); };
const status = (code) => () => new Response('x', { status: code });
try {
  let r = await run(status(429), () => Response.json(good));
  assert.equal(r.error, null); assert.equal(bridgeCalls, 2); assert.equal(r.map.get('BTC').binance, 0.0001);
  r = await run(status(429), status(429));
  assert.match(r.error, /HTTP 429/); assert.equal(r.map.size, 0);
  r = await run(status(403));
  assert.match(r.error, /HTTP 403/); assert.equal(bridgeCalls, 1, 'a refusal is not retried');
  r = await run(() => { throw Error('reset'); }, () => { throw Error('reset'); });
  assert.match(r.error, /fetch failed: reset/);

  bridge = [status(429), status(429)];
  const env = { FREE_PREVIEW_RATE: { limit: async () => ({ success: true }) } };
  const res = await app.request('/crypto/funding/preview', {}, env);
  assert.equal(res.status, 200);
  const row = (await res.json()).preview[0];
  assert.equal(row.funding.binance, null);
  assert.match(row.unavailable_venues.binance, /predictedFundings bridge: HTTP 429/);
  assert.match(row.unavailable_venues.bybit, /HTTP 429/);
  assert.ok(row.unavailable_venues.okx);
  assert.equal(row.venues_reporting, 1);
  assert.equal(row.venues_in_spread, 0);
  assert.equal(row.funding_spread_bps, null);
  console.log('funding bridge failure: retried, reported per venue, spread venue count present');
} finally { globalThis.fetch = original; }

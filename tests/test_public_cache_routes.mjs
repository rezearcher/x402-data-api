import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const { default: app } = await import('../src/index.ts');
let upstream = 0, bursts = 0, admissions = 0;
const env = {
  FREE_PREVIEW_RATE: {limit: async () => {bursts++; return {success: true};}},
  FREE_TRIAL_BUDGET: {idFromName: x => x, get: () => ({take: async () => {
    admissions++;
    return {exhausted: true, left: 0};
  }})},
};
const entries = new Map();
globalThis.caches = {default: {match: async key => entries.get(key.url)?.clone(),
  put: async (key, response) => {entries.set(key.url, response.clone());}}};
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => {
  upstream++;
  return Response.json({coins: Object.fromEntries(['bitcoin','ethereum','solana'].map(id => ['coingecko:' + id,
    {price: 100, symbol: id, confidence: 0.99, timestamp: Math.floor(Date.now()/1000)}]))});
};
try {
  const request = (suffix = '', headers) => app.fetch(new Request('https://demo.test/crypto/prices/preview' + suffix, {headers}), env);
  let res = await request();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=60');
  assert.equal((await res.json()).preview.length, 1);
  assert.ok(upstream > 0);
  const initial = upstream;
  res = await request();
  assert.equal(res.status, 200);
  assert.equal(upstream, initial, 'second public demo avoids upstream calls');
  assert.equal(bursts, 2, 'cache hits still obey the free burst guard');
  assert.equal(admissions, 0, 'fixed public demos do not use an arbitrary-input trial');
  res = await request('?coins=bitcoin');
  assert.equal(res.status, 429, 'custom query reaches trial enforcement even with a warm public cache');
  assert.equal(admissions, 1);
  assert.equal(upstream, initial);
  res = await request('', {Authorization: 'Bearer private-test'});
  assert.equal(res.status, 200);
  assert.ok(upstream > initial, 'credential-bearing request bypasses public response cache');
  assert.equal(entries.size, 1, 'private request never writes a shared entry');
  env.FREE_PREVIEW_RATE.limit = async () => ({success: false});
  res = await request();
  assert.equal(res.status, 429, 'warm cache cannot bypass burst denial');
  console.log('real demo route: backend reuse, trial isolation, private bypass and burst enforcement passed');
} finally {
  globalThis.fetch = originalFetch;
  delete globalThis.caches;
}

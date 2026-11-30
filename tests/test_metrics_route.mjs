import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const { default: app } = await import('../src/index.ts');

let reads = 0, paidReads = 0, fail = false, malformed = false;
const env = {
  USAGE_COUNTER: { idFromName: x => x, get: () => ({ fetch: async () => {
    reads++;
    return Response.json(fail ? {error: 'unavailable'} : malformed ? [] : {}, {status: fail ? 503 : 200});
  }}) },
  TRAFFIC_LOG: { idFromName: x => x, get: () => ({ getNetExternalPaid: async () => {
    paidReads++;
    return {external_calls: 0};
  }}) },
};
const entries = new Map();
globalThis.caches = { default: {
  match: async key => entries.get(key.url)?.clone(),
  put: async (key, value) => { entries.set(key.url, value.clone()); },
}};
const pending = [];
const ctx = { waitUntil: p => pending.push(p), passThroughOnException() {} };
async function request(query = '', bindings = env) {
  const response = await app.fetch(new Request('https://worker.test/metrics' + query), bindings, ctx);
  await Promise.all(pending.splice(0));
  return response;
}
let res = await request('?bust=1');
assert.equal(res.status, 200);
assert.equal((await res.json()).degraded, false);
assert.equal(reads, 1);
assert.equal(paidReads, 1);
res = await request('?bust=2');
assert.equal(res.status, 200);
assert.equal(reads, 1, 'query nonce must not trigger another snapshot');
assert.equal(paidReads, 1);

for (const condition of ['error', 'malformed', 'missing']) {
  entries.clear();
  fail = condition === 'error'; malformed = condition === 'malformed';
  res = await request('', condition === 'missing' ? {} : env);
  assert.equal(res.status, 503, condition);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  const body = await res.json();
  assert.equal(body.fiat, null);
  assert.equal(body.degraded, true);
  assert.equal(entries.size, 0);
}
fail = malformed = false;
res = await request('', {USAGE_COUNTER: env.USAGE_COUNTER});
assert.equal((await res.json()).degraded, true, 'missing net-external source must be explicit');
assert.equal(res.headers.get('Cache-Control'), 'public, max-age=60');
delete globalThis.caches;
console.log('metrics route: cache reuse, one snapshot, failure isolation, missing-source degradation passed');

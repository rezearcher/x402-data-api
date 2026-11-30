import assert from 'node:assert/strict';
import { publicCachePolicy, cacheablePublicResponse, withPublicCache } from '../src/public_response_cache.ts';

const url = 'https://public.test/crypto/prices/preview';
const request = (path = url, headers) => new Request(path, {headers});
for (const header of ['Authorization', 'Cookie', 'X-API-Key', 'X-Session-Token', 'X-Payment', 'Payment-Signature', 'X-RapidAPI-Proxy-Secret']) {
  assert.equal(publicCachePolicy(request(url, {[header]: 'private'})), null, header);
}
for (const path of ['/crypto/prices', '/mcp', '/metrics', '/x402/session/status', '/chain/token-report/preview']) {
  assert.equal(publicCachePolicy(request('https://public.test' + path)), null);
}
assert.equal(publicCachePolicy(request(url + '?coins=bitcoin')), null);
assert.equal(publicCachePolicy(new Request(url, {method: 'POST'})), null);
for (const path of ['/pm/markets/preview', '/defi/yield-entry-verdict/preview']) {
  assert.equal(publicCachePolicy(request('https://public.test' + path)).ttl, 60);
  assert.equal(publicCachePolicy(request('https://public.test' + path + '?pool=private')), null);
}
assert.notEqual(publicCachePolicy(request()).key.url, publicCachePolicy(request(url.replace('public.test', 'other.test'))).key.url);
for (const headers of [{'Set-Cookie': 'session=private'}, {'PAYMENT-RESPONSE': 'settled'}, {'Cache-Control': 'private'}, {'Cache-Control': 'no-store'}, {Vary: 'Cookie'}]) {
  assert.equal(await cacheablePublicResponse(Response.json({preview: [1]}, {headers})), false);
}
for (const body of [{trial: {left: 2}}, {degraded: true}, {preview: null}, {preview: []}, {error: 'unavailable'}]) {
  assert.equal(await cacheablePublicResponse(Response.json(body)), false);
}
assert.equal(await cacheablePublicResponse(Response.json({error: 'no'}, {status: 503})), false);

let calls = 0;
const entries = new Map();
const cache = {match: async key => entries.get(key.url)?.clone(), put: async (key,res) => {entries.set(key.url, res.clone());}};
const produce = async () => { calls++; return Response.json({preview: [{price: 10}]}); };
await withPublicCache(request(), produce, cache);
const hit = await withPublicCache(request(), produce, cache);
assert.equal(calls, 1);
assert.equal(hit.headers.get('Cache-Control'), 'public, max-age=60');
await withPublicCache(request(url + '?coins=secret'), produce, cache);
await withPublicCache(request(url, {Authorization: 'Bearer private'}), produce, cache);
assert.equal(calls, 3, 'custom/authenticated requests bypass shared cache even when public entry exists');
assert.equal(entries.size, 1);
const broken = {match: async () => {throw Error('cache down');}, put: async () => {throw Error('cache down');}};
assert.equal((await withPublicCache(request(), produce, broken)).status, 200);
console.log('selective public caching: reuse, host isolation, private/payment/trial exclusion, degraded rejection passed');

import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const { guardFreePreview } = await import('../src/free_preview_guard.ts');
const { default: app } = await import('../src/index.ts');
let rateOK = true, takes = [], burstCalls = 0, outage = false;
const env = { PAY_TO: '0x5765ae06a52dc7A0BB71c36A11db512c7ea9ed10', NETWORK: 'eip155:8453',
  FACILITATOR_URL: 'http://facilitator.test', FREE_PREVIEW_RATE: {limit: async () => { burstCalls++; return {success: rateOK}; }},
  FREE_TRIAL_BUDGET: {idFromName: x => x, get: () => ({take: async scope => {
    takes.push(scope);
    if (outage) throw Error('storage unavailable');
    return {exhausted: true, left: 0};
  }})}};
const req = (path, body) => new Request('http://local' + path, body ? {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : undefined);
const rpc = name => ({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: {url: 'https://target.test/mcp'}}});
assert.equal((await guardFreePreview(req('/crypto/prices/preview'), {})).status, 503);
assert.equal(await guardFreePreview(req('/crypto/prices'), {}), null);
assert.equal(await guardFreePreview(req('/mcp', rpc('crypto_prices')), {}), null);
assert.equal(await guardFreePreview(req('/mcp', {method: 'tools/list'}), {}), null);
for (const path of ['/mcp', '/sse']) {
  assert.equal((await guardFreePreview(req(path, rpc('scan_mcp_preview')), env)).status, 429);
  assert.equal(takes.at(-1), 'mcp-scan');
  assert.equal((await guardFreePreview(req(path, rpc('x402_receipt_verify_preview')), env)).status, 429);
  assert.equal(takes.at(-1), 'receipt');
}
assert.equal((await guardFreePreview(req('/mcp', [rpc('scan_mcp_preview'), rpc('crypto_prices')]), env)).status, 400);
assert.equal((await guardFreePreview(req('/mcp', Array(4).fill(rpc('crypto_prices_preview'))), env)).status, 429);
rateOK = false;
assert.equal(await guardFreePreview(req('/crypto/prices'), env), null, 'exhausted free burst budget cannot block paid route');
const before = takes.length;
assert.equal((await guardFreePreview(req('/scan/mcp/preview?url=https://target.test'), env)).status, 429);
assert.equal(takes.length, before, 'burst rejection precedes storage access');
const spoofed = req('/crypto/prices/preview');
spoofed.headers.set('PAYMENT-SIGNATURE', 'fake');
assert.equal((await guardFreePreview(spoofed, env)).status, 429);
rateOK = true;

// Real HTTP route must stop before upstream work when the allowance is used up
// or the storage binding fails. No live calls are permitted by this harness.
const originalFetch = globalThis.fetch;
let upstreamCalls = 0;
globalThis.fetch = async url => {
  if (String(url).endsWith('/supported')) return Response.json({kinds: ['eip155:8453','eip155:137','eip155:42161'].map(network => ({x402Version: 2, scheme: 'exact', network})), extensions: [], signers: {}});
  upstreamCalls++; throw Error('unexpected data upstream call');
};
try {
  let response = await app.fetch(req('/crypto/prices/preview?coins=bitcoin'), env);
  assert.equal(response.status, 429);
  assert.equal(upstreamCalls, 0);
  response = await app.fetch(req('/enrich/domain/preview?domain=example.com'), env);
  assert.equal(response.status, 429);
  assert.equal(takes.at(-1), 'enrich');
  assert.equal(upstreamCalls, 0);
  const beforeInvalid = takes.length;
  response = await app.fetch(req('/enrich/domain/preview?domain=invalid'), env);
  assert.equal(response.status, 400);
  assert.equal(takes.length, beforeInvalid, 'malformed domains consume no daily allowance');
  response = await app.fetch(req('/enrich/domain/preview'), {FREE_PREVIEW_RATE: env.FREE_PREVIEW_RATE});
  assert.equal(response.status, 503, 'unbound storage must not grant free enrichment');
  assert.equal(upstreamCalls, 0);
  outage = true;
  response = await app.fetch(req('/enrich/domain/preview?domain=example.com'), env);
  assert.equal(response.status, 503);
  assert.equal(upstreamCalls, 0);
  response = await app.fetch(req('/crypto/prices/preview?coins=bitcoin'), env);
  assert.equal(response.status, 503);
  assert.equal(upstreamCalls, 0);
  response = await app.fetch(req('/mcp', rpc('scan_mcp_preview')), env);
  assert.equal(response.status, 503);
  assert.equal(upstreamCalls, 0);
  // A fixed-demo MCP tool remains usable when its burst admission succeeds.
  outage = false;
  globalThis.fetch = async () => { upstreamCalls++; return Response.json({jsonrpc: '2.0', id: 1, result: '0x1'}); };
  response = await app.fetch(req('/mcp', rpc('chain_block_number_preview')), env);
  assert.equal(response.status, 200);
  assert.ok(upstreamCalls > 0, 'admitted MCP callback actually executes');
} finally { globalThis.fetch = originalFetch; }
console.log('HTTP/MCP guards: burst before storage, shared scopes, failure closed, paid/discovery isolation passed');

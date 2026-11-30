import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const {default: app} = await import('../src/index.ts');
const env = {FREE_PREVIEW_RATE: {limit: async () => ({success: true})},
  FREE_TRIAL_BUDGET: {idFromName: x => x, get: () => ({take: async () => ({left: 2, exhausted: false, receipt: 'test'})})}};
const original = globalThis.fetch;
let calls = [];
globalThis.fetch = async (input, init) => {
  const url = String(input); calls.push(url);
  if (url.includes('hyperliquid')) {
    if (JSON.parse(init.body).type === 'predictedFundings') return Response.json([]);
    return Response.json([{universe: Array.from({length: 20}, (_,i) => ({name: i ? 'COIN'+i : 'BTC'}))},
      Array.from({length: 20}, (_,i) => ({funding: '0.0001', premium: '0.1', markPx: '100', oraclePx: '100',
        openInterest: '100000', dayNtlVlm: String(1000000-i)}))]);
  }
  if (url.includes('funding-rate')) return Response.json({code: '0', data: [{fundingRate: '0.0002', nextFundingTime: '1800000000000'}]});
  if (url.includes('open-interest')) return Response.json({code: '0', data: [{oiUsd: '10000000'}]});
  if (url.includes('historicalFunding')) return Response.json({historicalFunding: [{rate: '0.0003'}]});
  if (url.includes('perpetualMarkets')) {
    const coin = new URL(url).searchParams.get('ticker');
    return Response.json({markets: {[coin]: {openInterest: '100000', oraclePrice: '100'}}});
  }
  if (url.includes('gateio')) return Response.json({funding_rate: '0.0004', position_size: 100000, quanto_multiplier: '1', mark_price: '100'});
  throw Error('Unexpected upstream');
};
try {
  const full = await app.request('/crypto/funding/preview?limit=20', {}, env);
  assert.equal(full.status, 200);
  const fullBody = await full.json();
  assert.equal(fullBody.data.length, 20);
  assert.equal(calls.length, 102, 'fixture covers all five per-instrument enrichments plus two shared requests');
  calls = [];
  const preview = await app.request('/crypto/funding/preview', {}, env);
  assert.equal(preview.status, 200);
  const body = await preview.json();
  assert.deepEqual(body.preview, fullBody.data.slice(0,1), 'sample preserves full first-instrument data');
  assert.equal(body.total_available, 20);
  assert.equal(calls.length, 7, 'cold free preview performs work only for the instrument it returns');
  calls = [];
  const mcp = await app.request('/mcp', {method: 'POST', headers: {'content-type':'application/json'},
    body: JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'crypto_funding_preview',arguments:{}}})}, env);
  assert.equal(mcp.status, 200);
  assert.ok((await mcp.text()).includes('BTC'));
  assert.equal(calls.length, 7, 'MCP cannot retain the expensive full-feed path');
  console.log('funding cold previews: 102 -> 7 upstream requests, identical first row; HTTP and MCP verified');
} finally { globalThis.fetch = original; }

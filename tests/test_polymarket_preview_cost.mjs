import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const {default: app} = await import('../src/index.ts');
const env = {FREE_PREVIEW_RATE: {limit: async () => ({success: true})},
  FREE_TRIAL_BUDGET: {idFromName: x => x, get: () => ({take: async () => ({left: 2, exhausted: false, receipt: 'test'})})}};
const markets = Array.from({length:20}, (_,i) => ({id: String(100+i), conditionId: 'condition-'+i,
  question:'Market '+i, slug:'market-'+i, outcomes:'["Yes","No"]', outcomePrices:'["0.6","0.4"]',
  clobTokenIds:'["token-a","token-b"]', active:true, bestBid:0.59, bestAsk:0.61, volume24hr:1000-i}));
const original=globalThis.fetch;
let calls=[], failTags=false;
globalThis.fetch=async input => {
  const url=new URL(String(input)); calls.push(url.pathname+url.search);
  if (url.pathname==='/markets') return Response.json(markets);
  if (url.pathname==='/events') return Response.json([{tags:[{label:'Economics'}],markets}]);
  if (url.pathname==='/markets/100/tags') return failTags ? new Response('',{status:503}) : Response.json([{label:'Economics'}]);
  throw Error('Unexpected endpoint '+url.pathname);
};
try {
  const full=await (await app.request('/pm/markets/preview?limit=20',{},env)).json();
  assert.equal(full.data.length,20);
  calls=[];
  let res=await app.request('/pm/markets/preview',{},env);
  assert.equal(res.status,200);
  let sample=await res.json();
  assert.deepEqual(sample.preview,full.data.slice(0,1));
  assert.equal(sample.total_available,20);
  assert.equal(calls.length,2);
  assert.equal(calls[1],'/markets/100/tags');
  assert.ok(!calls.some(u=>u.startsWith('/events')));
  calls=[];
  res=await app.request('/mcp',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'pm_markets_preview',arguments:{}}})},env);
  assert.equal(res.status,200);
  assert.ok((await res.text()).includes('Economics'));
  assert.equal(calls[1],'/markets/100/tags');
  failTags=true;
  sample=await (await app.request('/pm/markets/preview',{},env)).json();
  assert.deepEqual(sample.preview[0].tags,[]);
  assert.equal(sample.preview[0].question,markets[0].question);
  assert.equal(sample.preview[0].outcomePrices[0],0.6);
  console.log('Polymarket HTTP/MCP previews preserve first-row data; targeted tags replace broad event scans');
} finally {globalThis.fetch=original;}

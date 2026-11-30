import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const {default: app} = await import('../src/index.ts');
const {FreeTrialBudget, reserveAiPreview} = await import('../src/free_trial_budget.ts');
function namespace() {
  const objects = new Map();
  return {objects, idFromName: x => x, get: key => {
    if (!objects.has(key)) {
      const data = new Map();
      let queue = Promise.resolve();
      const tx = {
        get: async k => structuredClone(data.get(k)),
        put: async (k,v) => {data.set(k, structuredClone(v));},
        delete: async k => data.delete(k),
        setAlarm: async () => {},
      };
      const storage = {transaction(fn) {
        const work = queue.then(() => fn(tx));
        queue = work.catch(() => {});
        return work;
      }};
      objects.set(key, new FreeTrialBudget({storage}, {}));
    }
    return objects.get(key);
  }};
}

const ns = namespace();
const context = ip => ({env: {FREE_TRIAL_BUDGET: ns}, req: {header: () => ip}});
const client = await Promise.all(Array.from({length: 30}, () => reserveAiPreview(context('192.0.2.1'), 'ai')));
assert.equal(client.filter(x => x === 'allowed').length, 3);
const small = await Promise.all(Array.from({length: 30}, () => reserveAiPreview(context('192.0.2.1'), 'chat3b')));
assert.equal(small.filter(x => x === 'allowed').length, 10);
const global = await Promise.all(Array.from({length: 400}, (_,i) => reserveAiPreview(context(`10.0.${Math.floor(i/250)}.${i%250+1}`), 'chat70')));
assert.equal(global.filter(x => x === 'allowed').length, 297, 'ask/extract and 70B share the 300 free capacity');
const capacity = ns.get(ns.idFromName('free-ai-capacity-v1'));
const smallGlobal = await Promise.all(Array.from({length: 3050}, () => capacity.takeAiCapacity('small')));
assert.equal(smallGlobal.filter(Boolean).length, 2990);

let models = [], legacy = '0';
const env = {
  PAY_TO: '0x5765ae06a52dc7A0BB71c36A11db512c7ea9ed10', NETWORK: 'eip155:8453', FACILITATOR_URL: 'http://facilitator.test',
  FREE_PREVIEW_RATE: {limit: async () => ({success: true})},
  FREE_TRIAL_BUDGET: namespace(),
  API_KEYS: {get: async () => legacy, put: async () => {}},
  AI: {run: async model => {models.push(model); return {response: '{"name":"Ada"}'};}},
};
globalThis.fetch = async url => {
  if (String(url).endsWith('/supported')) return Response.json({kinds: ['eip155:8453','eip155:137','eip155:42161'].map(network => ({x402Version: 2, scheme: 'exact', network})), extensions: [], signers: {}});
  throw Error('unexpected network');
};
const get = path => app.request(path, {headers: {'cf-connecting-ip': '192.0.2.5'}}, env);
const chat = (model, binding = env) => app.request('/v1/chat/completions/preview', {method: 'POST', headers: {'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.5'}, body: JSON.stringify({model, messages: [{role: 'user', content: 'hello'}]})}, binding);
const calls = await Promise.all(Array.from({length: 20}, (_,i) => get(i%2 ? '/ai/ask/preview?q=hello' : '/ai/extract/preview?text=Ada&fields=name')));
assert.equal(calls.filter(r => r.status === 200).length, 3);
assert.equal(calls.filter(r => r.status === 429).length, 17);
assert.equal(models.length, 3, 'shared ask/extract allowance bounds actual inference');
models = [];
for (let i=0;i<3;i++) assert.match((await (await chat()).json()).model, /70b/);
assert.match((await (await chat()).json()).model, /3b/);
assert.equal(models.filter(x => x.includes('70b')).length, 3);
assert.equal(models.filter(x => x.includes('3.2-3b')).length, 1);
const fresh = {...env, FREE_TRIAL_BUDGET: namespace()};
models = [];
assert.match((await (await chat('llama-3.2-3b',fresh)).json()).model, /3b/);
for (let i=0;i<3;i++) assert.match((await (await chat(undefined,fresh)).json()).model, /70b/);
assert.equal(models.filter(x => x.includes('70b')).length, 3, 'small-model opt-in preserves all three premium tastes');
models = [];
const failed = {...env, FREE_TRIAL_BUDGET: {idFromName: x=>x, get: ()=>({take: async()=>{throw Error('outage');}})}};
const sample = await (await chat(undefined, failed)).json();
assert.match(sample.choices[0].message.content, /unavailable/);
assert.equal(models.length, 0);
const failingAi = {...env, FREE_TRIAL_BUDGET: namespace(), AI: {run: async () => {models.push('failed'); throw Error('inference failed');}}};
for (let i=0;i<4;i++) await app.request('/ai/ask/preview?q=hello', {}, failingAi);
assert.equal(models.length, 3, 'failed inference consumes resources and cannot be retried without limit');
models = [];
legacy = '400';
assert.equal((await get('/ai/ask/preview?q=hello')).status, 503);
assert.equal(models.length, 0, 'legacy paid-shared cap remains binding');
const realNow = Date.now;
try {
  Date.now = () => realNow() + 86400000;
  assert.equal(await capacity.takeAiCapacity('standard'), true, 'new UTC day renews global capacity');
  assert.equal(await reserveAiPreview(context('192.0.2.1'), 'ai'), 'allowed');
} finally { Date.now = realNow; }
console.log('AI previews: concurrent client/global limits, shared ask/extract budget, unchanged model tiers, outage and legacy cap checks passed');

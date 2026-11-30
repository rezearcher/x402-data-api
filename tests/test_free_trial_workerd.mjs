/** Real local workerd/SQLite transactions, not a serializing JavaScript fake. */
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

const bundle = await build({stdin: {contents: `
  export { FreeTrialBudget } from './src/free_trial_budget.ts';
  export default { async fetch(req, env) {
    const url = new URL(req.url);
    const obj = env.FREE_TRIAL_BUDGET.get(env.FREE_TRIAL_BUDGET.idFromName(url.searchParams.get('identity') || 'test'));
    const scope = url.searchParams.get('scope') || 'prices';
    if (url.pathname === '/capacity') return Response.json(await obj.takeAiCapacity('standard'));
    if (url.pathname === '/refund') { await obj.refund(scope, url.searchParams.get('receipt')); return new Response('ok'); }
    return Response.json(await obj.take(scope));
  }};
`, resolveDir: process.cwd(), loader: 'ts'}, bundle: true, format: 'esm', write: false, external: ['cloudflare:workers']});
const mf = new Miniflare({modules: true, script: bundle.outputFiles[0].text,
  compatibilityDate: '2025-06-01', durableObjects: {FREE_TRIAL_BUDGET: {className: 'FreeTrialBudget', useSQLite: true}}});
try {
  const call = async query => (await mf.dispatchFetch('http://local/' + query)).json();
  const results = await Promise.all(Array.from({length: 50}, () => call('')));
  const admitted = results.filter(r => !r.exhausted);
  assert.equal(admitted.length, 3, 'real SQLite transactions must admit exactly three concurrent requests');
  assert.equal(new Set(admitted.map(r => r.receipt)).size, 3);
  assert.equal((await call('?scope=yields')).left, 2);
  assert.equal((await call('?identity=another')).left, 2);
  const refund = '/refund?receipt=' + admitted[0].receipt;
  await Promise.all(Array.from({length: 10}, () => mf.dispatchFetch('http://local' + refund)));
  const after = await Promise.all(Array.from({length: 10}, () => call('')));
  assert.equal(after.filter(r => !r.exhausted).length, 1, 'repeated refunds must restore only one allowance');
  const capacity = await Promise.all(Array.from({length: 350}, () => call('capacity?identity=global-ai')));
  assert.equal(capacity.filter(Boolean).length, 300, 'global free inference capacity is atomic in SQLite');
  const small = await Promise.all(Array.from({length: 30}, () => call('?scope=chat3b')));
  assert.equal(small.filter(r => !r.exhausted).length, 10);
  console.log('workerd: concurrent daily quota, AI global capacity and idempotent refunds passed');
} finally {
  await mf.dispose();
}

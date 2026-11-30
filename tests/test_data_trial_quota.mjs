/** Atomic allowances, request-local refunds and unavailable-storage behavior. */
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const { trialQuota, refundTrial } = await import('../src/index.ts');
const { FreeTrialBudget, clientNetwork } = await import('../src/free_trial_budget.ts');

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
const ctx = (ip = '1.2.3.4', binding = ns) => ({env: {FREE_TRIAL_BUDGET: binding}, req: {header: () => ip}});
const calls = await Promise.all(Array.from({length: 50}, () => trialQuota(ctx(), 'yields')));
assert.equal(calls.filter(r => !r.exhausted).length, 3);
const enrich = await Promise.all(Array.from({length: 50}, () => trialQuota(ctx(), 'enrich')));
assert.equal(enrich.filter(r => !r.exhausted).length, 3);
assert.equal((await trialQuota(ctx(), 'prices')).left, 2);
assert.equal((await trialQuota(ctx('2.3.4.5'), 'yields')).left, 2);
const refundContext = ctx('3.4.5.6');
const first = await trialQuota(refundContext, 'yieldverdict');
assert.equal(first.left, 2);
await refundTrial(refundContext, 'yieldverdict');
await refundTrial(refundContext, 'yieldverdict');
assert.equal((await trialQuota(ctx('3.4.5.6'), 'yieldverdict')).left, 2);
await refundTrial(ctx('3.4.5.6'), 'yieldverdict'); // no reservation in this request
assert.equal((await trialQuota(ctx('3.4.5.6'), 'yieldverdict')).left, 1);
for (const binding of [undefined, {idFromName: x => x, get: () => ({take: async () => {throw Error('quota');}})}]) {
  const c = {env: {FREE_TRIAL_BUDGET: binding}, req: {header: () => '1.2.3.4'}};
  await assert.rejects(trialQuota(c, 'yields'), error => error.status === 503);
  await refundTrial(c, 'yields');
}
assert.equal(clientNetwork('2001:db8:1:2::1'), clientNetwork('2001:0db8:0001:0002:ffff:1234:aaaa:9999'));
assert.notEqual(clientNetwork('2001:db8:1:2::1'), clientNetwork('2001:db8:1:3::1'));
assert.equal(clientNetwork('::ffff:192.0.2.1'), clientNetwork('192.0.2.1'));
assert.equal(clientNetwork('invalid'), 'unknown');
assert.equal(clientNetwork('256.1.2.3'), 'unknown');
console.log('atomic daily allowance, request-local refunds, unavailable storage and IPv6 network checks passed');

import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./cfw-hooks.mjs', import.meta.url));
const {selectDefiYields, normalizeDefiLlamaPool, resolveChainAlias, matchesProjectFamily} = await import('../src/index.ts');

// Differential reference: the previous normalize-all implementation. Stable
// ties, missing values, project families and chain aliases must stay identical.
function previous(pools, limit, project, chain, stable, sort) {
  const wantChain = resolveChainAlias(chain ?? '');
  return pools.map(normalizeDefiLlamaPool).filter(p =>
    (!project || matchesProjectFamily(p.project, project)) &&
    (!wantChain || p.chain.toLowerCase() === wantChain) && (!stable || p.stablecoin))
    .sort((a,b) => sort === 'risk_adjusted'
      ? (b.risk_adjusted_apy ?? -Infinity) - (a.risk_adjusted_apy ?? -Infinity)
      : (b.tvlUsd ?? 0) - (a.tvlUsd ?? 0)).slice(0,limit);
}
const pools = Array.from({length: 2000}, (_,i) => ({
  pool: 'pool-' + i, project: ['aave-v3','aave-v2','compound-v3'][i%3],
  chain: ['Ethereum','Base','Arbitrum'][i%3], symbol: 'USDC', stablecoin: i%2 === 0,
  tvlUsd: i%23 === 0 ? null : i%100, apy: i%7 === 0 ? null : i%13,
  sigma: i%9 === 0 ? null : i%4,
  predictions: {predictedClass: 'Stable/Up', predictedProbability: 80},
}));
for (const sort of ['tvl','risk_adjusted']) for (const limit of [1,20,100])
for (const project of [undefined,'aave','compound-v3']) for (const chain of [undefined,'eth','base'])
for (const stable of [false,true]) {
  assert.deepEqual(selectDefiYields(pools,limit,project,chain,stable,sort), previous(pools,limit,project,chain,stable,sort));
}
let normalized = 0;
const large = Array.from({length: 20000}, (_,i) => ({
  pool: String(i), chain: 'Base', project: 'aave-v3', tvlUsd: i, apy: 3,
  get predictions() { normalized++; return undefined; },
}));
const result = selectDefiYields(large, 1, undefined, undefined, false);
assert.equal(result[0].pool, '19999');
assert.equal(normalized, 2, 'only the selected pool reads its two prediction fields');
assert.equal(large[0].pool, '0', 'input universe must not be reordered');
console.log('yield selection: 108 differential cases match; 1 of 20,000 pools normalized for a one-pool preview');

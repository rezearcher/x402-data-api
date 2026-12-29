/**
 * A facilitator outage at startup: 503 + Retry-After, never cached, never free.
 *   node tests/test_facilitator_down.mjs
 */
import assert from "node:assert";
import { register } from "node:module";

register(new URL("./cfw-hooks.mjs", import.meta.url));

let up = false;
let calls = 0;
globalThis.fetch = async (input) => {
  if (!String(input?.url ?? input).endsWith("/supported")) return new Response("{}", { status: 500 });
  calls++;
  return up
    ? Response.json({
        kinds: ["eip155:8453", "eip155:137", "eip155:42161"].flatMap((network) =>
          ["exact", "upto"].map((scheme) => ({ x402Version: 2, scheme, network, extra: { facilitatorAddress: "0x0000000000000000000000000000000000000002" } }))),
        extensions: [],
        signers: {},
      })
    : Response.json({ message: "Service Unavailable" }, { status: 503 });
};
let now = Date.now();
Date.now = () => now;

const { default: worker } = await import("../src/index.ts");
const env = { PAY_TO: "0x5765ae06a52dc7A0BB71c36A11db512c7ea9ed10" };
const ctx = { waitUntil() {}, passThroughOnException() {} };
const get = () => worker.fetch(new Request("https://api.greyridgesignals.ai/crypto/prices"), env, ctx);

for (let i = 0; i < 2; i++) {
  const res = await get();
  assert.strictEqual(res.status, 503);
  assert.strictEqual(res.headers.get("retry-after"), "10");
  assert.strictEqual((await res.json()).error, "payment_temporarily_unavailable");
}
assert.strictEqual(calls, 1, "no second facilitator call inside the backoff");

up = true;
now += 11_000;
const res = await get();
assert.strictEqual(res.status, 402, "recovers in the same isolate");
assert.ok(res.headers.get("payment-required"));
assert.strictEqual(calls, 2);
console.log("test_facilitator_down: 503 while down, 402 after recovery");

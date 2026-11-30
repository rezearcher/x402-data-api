import { DurableObject } from "cloudflare:workers";
import { HTTPException } from "hono/http-exception";

export const TRIAL_PER_DAY = 3;
const DAY_MS = 86_400_000;
const SCOPES = new Set(["prices", "funding", "yields", "pm", "yieldverdict", "yieldrotation", "epssmovers", "security", "receipt", "mcp-scan", "enrich", "ai", "chat70", "chat3b"]);
type Ledger = { day: number; scopes: Record<string, string[]> };
type Reservation = { left: number; exhausted: boolean; receipt?: string };

/** One object per hashed client network. All allowance mutations use a
 * storage transaction; refunds require the exact reservation, once only. */
export class FreeTrialBudget extends DurableObject {
  async take(scope: string): Promise<Reservation> {
    if (!SCOPES.has(scope)) throw new Error("Unknown free trial scope");
    const day = Math.floor(Date.now() / DAY_MS);
    const limit = scope === "chat3b" ? 10 : TRIAL_PER_DAY;
    return this.ctx.storage.transaction(async tx => {
      const previous = await tx.get<Ledger>("ledger");
      const ledger: Ledger = previous?.day === day ? previous : {day, scopes: {}};
      const receipts = ledger.scopes[scope] ?? [];
      if (receipts.length >= limit) return {left: 0, exhausted: true};
      const receipt = crypto.randomUUID();
      ledger.scopes[scope] = [...receipts, receipt];
      await tx.put("ledger", ledger);
      // Expire idle identities; the day field remains authoritative if alarm
      // delivery is late. Set only on first admission of a new day.
      if (previous?.day !== day) await tx.setAlarm((day + 2) * DAY_MS);
      return {left: limit - receipts.length - 1, exhausted: false, receipt};
    });
  }

  // One named object holds free inference capacity. Counts, not receipt arrays,
  // keep its storage bounded. Paid routes retain their existing capacity checks.
  async takeAiCapacity(tier: "standard" | "small"): Promise<boolean> {
    if (tier !== "standard" && tier !== "small") throw new Error("Unknown AI tier");
    const day = Math.floor(Date.now() / DAY_MS);
    const limit = tier === "small" ? 3000 : 300;
    return this.ctx.storage.transaction(async tx => {
      const previous = await tx.get<{day: number; standard: number; small: number}>("ai_capacity");
      const ledger = previous?.day === day ? previous : {day, standard: 0, small: 0};
      if (ledger[tier] >= limit) return false;
      ledger[tier]++;
      await tx.put("ai_capacity", ledger);
      if (previous?.day !== day) await tx.setAlarm((day + 2) * DAY_MS);
      return true;
    });
  }

  async refund(scope: string, receipt: string): Promise<void> {
    if (!SCOPES.has(scope)) return;
    await this.ctx.storage.transaction(async tx => {
      const ledger = await tx.get<Ledger>("ledger");
      if (!ledger || ledger.day !== Math.floor(Date.now() / DAY_MS)) return;
      const receipts = ledger.scopes[scope] ?? [];
      if (!receipts.includes(receipt)) return;
      ledger.scopes[scope] = receipts.filter(r => r !== receipt);
      await tx.put("ledger", ledger);
    });
  }

  async alarm(): Promise<void> {
    // A delayed alarm must not delete an allowance renewed by recent traffic.
    await this.ctx.storage.transaction(async tx => {
      const ledger = await tx.get<Ledger>("ledger");
      if (ledger && ledger.day + 2 <= Math.floor(Date.now() / DAY_MS)) await tx.delete("ledger");
      const capacity = await tx.get<{day: number}>("ai_capacity");
      if (capacity && capacity.day + 2 <= Math.floor(Date.now() / DAY_MS)) await tx.delete("ai_capacity");
    });
  }
}

export type FreeTrialEnv = {
  FREE_TRIAL_BUDGET?: DurableObjectNamespace<FreeTrialBudget>;
  FREE_PREVIEW_RATE?: RateLimit;
};
type Context = {env: FreeTrialEnv; req: {header(name: string): string | undefined}};

/** IPv6 privacy-address rotation within a /64 shares one allowance. */
export function clientNetwork(raw: string | undefined): string {
  if (!raw) return "unknown";
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)) {
    const parts = raw.split(".").map(Number);
    return parts.every(n => n <= 255) ? parts.join(".") : "unknown";
  }
  if (!raw.includes(":") || !/^[0-9a-fA-F:.]+$/.test(raw)) return "unknown";
  let canonical: string;
  try { canonical = new URL(`http://[${raw}]/`).hostname.slice(1, -1); }
  catch { return "unknown"; }
  const halves = canonical.split("::");
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves[1] ? halves[1].split(":") : [];
  const words = halves.length === 2 ? [...left, ...Array(8 - left.length - right.length).fill("0"), ...right] : left;
  const numbers = words.map(w => parseInt(w, 16));
  if (numbers.slice(0, 5).every(n => n === 0) && numbers[5] === 0xffff) {
    return `${numbers[6] >> 8}.${numbers[6] & 255}.${numbers[7] >> 8}.${numbers[7] & 255}`;
  }
  return numbers.slice(0, 4).map(n => n.toString(16)).join(":") + "::/64";
}

export async function clientKey(c: Context): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientNetwork(c.req.header("cf-connecting-ip"))));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

// Request-local receipts never come from caller headers or query parameters.
const reservations = new WeakMap<object, Map<string, {stub: DurableObjectStub<FreeTrialBudget>; receipt: string}>>();
export async function reserveTrial(c: Context, scope: string): Promise<Reservation> {
  try {
    const ns = c.env.FREE_TRIAL_BUDGET;
    if (!ns) throw new Error("missing binding");
    const stub = ns.get(ns.idFromName(await clientKey(c)));
    const result = await stub.take(scope);
    if (result.receipt) {
      const local = reservations.get(c) ?? new Map();
      local.set(scope, {stub, receipt: result.receipt});
      reservations.set(c, local);
    }
    return result;
  } catch {
    throw new HTTPException(503, {res: Response.json({error: "Free trial allowance temporarily unavailable; retry later or use the paid endpoint."},
      {status: 503, headers: {"Cache-Control": "no-store", "Retry-After": "60"}})});
  }
}

export async function releaseTrial(c: Context, scope: string): Promise<void> {
  const local = reservations.get(c);
  const reservation = local?.get(scope);
  if (!reservation) return;
  local!.delete(scope);
  try { await reservation.stub.refund(scope, reservation.receipt); } catch { /* no additional allowance on failure */ }
}

/** Reserve both limits before free inference. Failed model attempts still cost
 * resources and consume admission. A rejected capacity check refunds only the
 * client reservation; an ambiguous global failure never grants extra capacity. */
export async function reserveAiPreview(c: Context, scope: "ai" | "chat70" | "chat3b"): Promise<"allowed" | "client_limit" | "capacity_limit"> {
  const client = await reserveTrial(c, scope);
  if (client.exhausted) return "client_limit";
  try {
    const ns = c.env.FREE_TRIAL_BUDGET!;
    const global = ns.get(ns.idFromName("free-ai-capacity-v1"));
    if (await global.takeAiCapacity(scope === "chat3b" ? "small" : "standard")) return "allowed";
    await releaseTrial(c, scope);
    return "capacity_limit";
  } catch {
    await releaseTrial(c, scope);
    throw new HTTPException(503, {res: Response.json({error: "Free AI allowance temporarily unavailable."},
      {status: 503, headers: {"Cache-Control": "no-store", "Retry-After": "60"}})});
  }
}

import { clientKey, reserveTrial, type FreeTrialEnv } from "./free_trial_budget.ts";

export const FREE_MCP_TOOLS = new Set([
  "scan_mcp_preview", "crypto_prices_preview", "crypto_funding_preview", "defi_yields_preview",
  "pm_markets_preview", "chain_block_number_preview", "chain_gas_price_preview",
  "chain_token_security_preview", "chain_token_report_preview", "gate_swap_preview",
  "yield_entry_verdict_preview", "simulate_preview", "x402_receipt_verify_preview",
]);

function unavailable(status: number, message: string): Response {
  return Response.json({error: message}, {status, headers: {"Cache-Control": "no-store", "Retry-After": "60"}});
}

async function boundedJson(request: Request): Promise<unknown> {
  const reader = request.clone().body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 1_048_576) {
      void reader.cancel().catch(() => {});
      throw new RangeError("MCP request exceeds 1 MiB");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Runs before route work and payment handling. Payment headers alone confer no
 * free-preview exemption. Paid routes never consume free allowances. */
export async function guardFreePreview(request: Request, env: FreeTrialEnv): Promise<Response | null> {
  const url = new URL(request.url);
  const context = {env, req: {header: (name: string) => request.headers.get(name) ?? undefined}};
  const scopes: string[] = [];
  let cost = 0;
  if ((url.pathname === "/mcp" || url.pathname === "/sse") && request.method === "POST") {
    let body: any;
    try { body = await boundedJson(request); }
    catch (error) {
      if (error instanceof RangeError) return unavailable(413, error.message);
      return null; // Existing MCP parser reports malformed JSON.
    }
    const calls = (Array.isArray(body) ? body : [body]).filter(item => item?.method === "tools/call");
    const previews = calls.filter(item => FREE_MCP_TOOLS.has(item?.params?.name));
    cost = previews.length;
    // Never charge a mixed batch then reject its free work after settlement.
    if (cost && calls.length !== cost) return unavailable(400, "Send free previews and paid tools in separate requests.");
    if (cost > 3) return unavailable(429, "At most three free preview calls per batch.");
    for (const item of previews) {
      if (item.params.name === "scan_mcp_preview") scopes.push("mcp-scan");
      if (item.params.name === "x402_receipt_verify_preview") scopes.push("receipt");
    }
  } else if (url.pathname.endsWith("/preview") || url.searchParams.get("preview") === "true") {
    cost = 1;
    if (url.pathname === "/scan/mcp/preview" && request.method === "GET" && url.searchParams.has("url")) scopes.push("mcp-scan");
    if (url.pathname === "/chain/token-balance/preview" && (url.searchParams.has("address") || url.searchParams.has("token"))) scopes.push("security");
  }
  if (!cost) return null;
  try {
    if (!env.FREE_PREVIEW_RATE) return unavailable(503, "Free previews temporarily unavailable; retry later or use the paid endpoint.");
    const key = await clientKey(context);
    for (let i = 0; i < cost; i++) {
      if (!(await env.FREE_PREVIEW_RATE.limit({key})).success) return unavailable(429, "Free preview burst limit reached; retry later.");
    }
    for (const scope of scopes) {
      if ((await reserveTrial(context, scope)).exhausted) return unavailable(429, "Free daily allowance exhausted; use the paid endpoint or retry tomorrow.");
    }
    return null;
  } catch {
    return unavailable(503, "Free preview allowance temporarily unavailable; retry later or use the paid endpoint.");
  }
}

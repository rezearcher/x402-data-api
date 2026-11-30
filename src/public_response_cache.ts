/** Explicit public-only cache. Custom queries and caller credentials never
 * share entries; paid and trial responses are excluded even on an allowed URL.
 * Cache API reduces backend work, not Worker request counts. */
const PUBLIC_TTLS = new Map([
  ["/openapi.json", 900], ["/llms.txt", 900],
  ["/.well-known/x402", 900], ["/.well-known/x402.json", 900],
  ["/crypto/prices/preview", 60], ["/crypto/funding/preview", 60],
  ["/defi/yields/preview", 60],
  ["/pm/markets/preview", 60], ["/defi/yield-entry-verdict/preview", 60],
]);
const PRIVATE_HEADERS = ["authorization", "cookie", "x-api-key", "x-session-token",
  "x-payment", "payment-signature", "x-rapidapi-proxy-secret", "x-cdp-internal-secret"];

export function publicCachePolicy(request: Request): {key: Request; ttl: number} | null {
  const url = new URL(request.url);
  const ttl = PUBLIC_TTLS.get(url.pathname);
  if (!ttl || request.method !== "GET" || url.search || PRIVATE_HEADERS.some(h => request.headers.has(h))) return null;
  url.search = "?public-cache=v1"; // separate from pre-existing application caches
  return {key: new Request(url), ttl};
}

export async function cacheablePublicResponse(response: Response): Promise<boolean> {
  if (response.status !== 200 || response.headers.has("set-cookie") || response.headers.has("payment-response")) return false;
  if (/\b(private|no-store|no-cache)\b/i.test(response.headers.get("cache-control") ?? "")) return false;
  const vary = (response.headers.get("vary") ?? "").toLowerCase().split(",").map(s => s.trim()).filter(Boolean);
  if (vary.some(v => v !== "accept-encoding")) return false;
  if ((response.headers.get("content-type") ?? "").includes("application/json")) {
    try {
      const body: any = await response.clone().json();
      if (!body || body.error || body.degraded === true || body.trial || body.available === false ||
          body.status === "temporarily_unavailable" || body.preview === null ||
          (Array.isArray(body.preview) && body.preview.length === 0)) return false;
    } catch { return false; }
  }
  return true;
}

export async function withPublicCache(request: Request, produce: () => Promise<Response>, cache?: Cache): Promise<Response> {
  const policy = publicCachePolicy(request);
  if (!cache || !policy) return produce();
  try {
    const hit = await cache.match(policy.key);
    if (hit && await cacheablePublicResponse(hit)) return hit;
  } catch { /* cache is an optimization; a cache outage must not break service */ }
  const response = await produce();
  if (!await cacheablePublicResponse(response)) return response;
  const output = new Response(response.body, response);
  output.headers.set("Cache-Control", `public, max-age=${policy.ttl}`);
  try { await cache.put(policy.key, output.clone()); } catch { /* serve the actual response */ }
  return output;
}

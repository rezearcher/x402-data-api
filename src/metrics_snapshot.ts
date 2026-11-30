import { getMetrics, getFunnelMetrics, getFiatMetrics, getBadgeImpressionMetrics,
  type UsageCounterLike } from "./usage.ts";

export const METRICS_MAX_AGE_S = 3600;

/** Query parameters do not change this aggregate; never let them bypass its cache. */
export function metricsCacheKey(url: string): Request {
  const key = new URL(url);
  key.search = "";
  key.hash = "";
  return new Request(key.toString());
}

/** A failed read is unavailable, not four independent fabricated zero summaries. */
export async function readUsageSnapshot(counter: UsageCounterLike | undefined) {
  if (!counter) throw new Error("Usage counter unavailable");
  const snapshot = await counter.snapshot();
  const shared = { ...counter, snapshot: async () => snapshot };
  const [metrics, funnel, fiat, badge_impressions] = await Promise.all([
    getMetrics(shared), getFunnelMetrics(shared), getFiatMetrics(shared),
    getBadgeImpressionMetrics(shared),
  ]);
  return { ...metrics, funnel, fiat, badge_impressions };
}

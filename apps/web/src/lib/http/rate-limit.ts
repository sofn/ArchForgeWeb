/**
 * In-memory sliding-window rate limiter.
 *
 * Scope: per server instance — good enough for a single-container deployment
 * and for blunt abuse (credential stuffing, proxy hammering). For multi-replica
 * deployments swap the Map for Redis (same interface) — the call sites should
 * not care.
 */

const buckets = new Map<string, number[]>();
const MAX_TRACKED_KEYS = 5000;

/**
 * @returns true when the request is within budget; false when it exceeds it.
 */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);

  if (hits.length >= limit) {
    buckets.set(key, hits);
    return false;
  }
  hits.push(now);
  buckets.set(key, hits);

  if (buckets.size > MAX_TRACKED_KEYS) {
    // First drop expired buckets; if still above the hard cap (e.g. spoofed IP burst
    // inside one window), evict the oldest tracked keys FIFO to bound memory strictly.
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
    }
    while (buckets.size > MAX_TRACKED_KEYS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }
  return true;
}

export function resetRateLimitBucketsForTest(): void {
  buckets.clear();
}

export function getRateLimitBucketCountForTest(): number {
  return buckets.size;
}

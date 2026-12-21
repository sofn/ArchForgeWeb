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

/**
 * Extracts client IP for rate-limit buckets without trusting client-spoofed left-most
 * `X-Forwarded-For` entries.
 *
 * Set `TRUSTED_PROXY_HOPS` (e.g. `1` behind a single reverse proxy) to select the hop
 * appended by the edge proxy from the right; defaults to `x-real-ip` or the rightmost
 * `x-forwarded-for` entry when `TRUSTED_PROXY_HOPS` is unset.
 */
export function clientIp(request: Request): string {
  const trustedHops = Math.max(0, Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "0", 10) || 0);
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    const hops = fwd
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (hops.length > 0) {
      const idx = trustedHops > 0 ? Math.max(0, hops.length - trustedHops) : hops.length - 1;
      return hops[idx] ?? "local";
    }
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}

export function resetRateLimitBucketsForTest(): void {
  buckets.clear();
}

export function getRateLimitBucketCountForTest(): number {
  return buckets.size;
}

export function tooManyRequests(retryAfterSeconds: number): Response {
  return new Response(JSON.stringify({ code: 429, message: "Too many requests" }), {
    status: 429,
    headers: {
      "Content-Type": "application/json",
      "Retry-After": String(retryAfterSeconds),
    },
  });
}

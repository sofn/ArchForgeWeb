const PROXY_BLOCKLIST = new Set([
  "web/login",
  "web/register",
  "web/refresh-token",
  "web/logout",
]);

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export type NormalizedProxyPathResult =
  | { ok: true; encodedPath: string; normalizedPath: string }
  | { ok: false; status: 400 | 404 };

/**
 * Validates and normalizes the `/api/proxy/...` suffix:
 * - Rejects malformed percent-encoding, empty segments, dot-segments, slashes/backslashes inside
 *   decoded segments, and control characters (400).
 * - Requires the `web/...` prefix and blocks auth endpoints (404).
 */
export function normalizeProxyPath(requestPathname: string): NormalizedProxyPathResult {
  if (!requestPathname.startsWith("/api/proxy/")) {
    return { ok: false, status: 404 };
  }
  const rawSuffix = requestPathname.slice("/api/proxy/".length);
  if (!rawSuffix || rawSuffix.includes("\\") || hasControlChar(rawSuffix)) {
    return { ok: false, status: 400 };
  }
  const rawSegments = rawSuffix.split("/");
  const decodedSegments: string[] = [];
  for (const rawSeg of rawSegments) {
    if (!rawSeg) {
      return { ok: false, status: 400 };
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSeg);
    } catch {
      return { ok: false, status: 400 };
    }
    if (
      !decoded ||
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      decoded.includes("?") ||
      decoded.includes("#") ||
      hasControlChar(decoded)
    ) {
      return { ok: false, status: 400 };
    }
    decodedSegments.push(decoded);
  }

  const normalizedLower = decodedSegments.join("/").toLowerCase();
  if (decodedSegments[0]?.toLowerCase() !== "web" || PROXY_BLOCKLIST.has(normalizedLower)) {
    return { ok: false, status: 404 };
  }

  return {
    ok: true,
    normalizedPath: decodedSegments.join("/"),
    encodedPath: decodedSegments.map((seg) => encodeURIComponent(seg)).join("/"),
  };
}

import type { NextRequest } from "next/server";

const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

/**
 * Validates that a redirect target is strictly same-origin and contains no
 * ASCII control characters or backslashes that WHATWG URL parsing strips.
 */
export function safeRedirectTarget(raw: string | null | undefined, origin: string): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || CONTROL_CHAR_RE.test(raw)) {
    return null;
  }
  try {
    const parsed = new URL(raw, origin);
    if (parsed.origin !== origin) {
      return null;
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/**
 * Resolves the external origin seen by the browser when Next.js runs behind a
 * reverse proxy or binds to `localhost` while accessed via `127.0.0.1` / a public host.
 */
export function expectedRequestOrigin(request: NextRequest): string {
  const rawHost =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim();
  if (!rawHost) {
    return request.nextUrl.origin;
  }
  const rawProto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() ||
    request.nextUrl.protocol.replace(":", "");
  const proto = rawProto === "https" ? "https" : "http";
  return `${proto}://${rawHost}`;
}

/**
 * Defense-in-depth CSRF check for BFF mutating routes (`POST`/`PUT`/`PATCH`/`DELETE`):
 * - Rejects cross-site and sibling same-site requests (`Sec-Fetch-Site` must be `same-origin` or `none` when present).
 * - Rejects mismatched `Origin` headers (when present, must match the request's Host/X-Forwarded-Host origin or `nextUrl.origin`).
 */
export function isSameOriginMutation(request: NextRequest): boolean {
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }
  const origin = request.headers.get("origin")?.trim();
  if (origin) {
    const expected = expectedRequestOrigin(request);
    if (origin !== expected && origin !== request.nextUrl.origin) {
      return false;
    }
  }
  return true;
}

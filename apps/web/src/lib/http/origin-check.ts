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
 * Defense-in-depth CSRF check for BFF mutating routes (`POST`/`PUT`/`PATCH`/`DELETE`):
 * - Rejects cross-site and sibling same-site requests (`Sec-Fetch-Site` must be `same-origin` or `none` when present).
 * - Rejects mismatched `Origin` headers (when present, must equal `request.nextUrl.origin`).
 */
export function isSameOriginMutation(request: NextRequest): boolean {
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }
  const origin = request.headers.get("origin")?.trim();
  if (origin && origin !== request.nextUrl.origin) {
    return false;
  }
  return true;
}

import type { IncomingHttpHeaders, ServerResponse } from "node:http";
import { resolveSafeTokenHeaderName } from "../lib/http/shared.js";

export const AUTH_COOKIE_TOKEN = "token";
export const AUTH_COOKIE_TOKEN_NAME = "tokenName";
export const AUTH_COOKIE_REFRESH = "refreshToken";
export const AUTH_COOKIE_HAS_SESSION = "hasSession";

export interface TokenBundle {
  accessToken: string;
  tokenName?: string;
  refreshToken?: string;
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/** Parses a `Cookie` HTTP header into a key/value map. */
export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!name) continue;
    try {
      result[name] = decodeURIComponent(rawValue);
    } catch {
      result[name] = rawValue;
    }
  }
  return result;
}

function serializeCookie(
  name: string,
  value: string,
  opts: { httpOnly?: boolean; secure?: boolean; maxAge?: number } = {}
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "SameSite=Lax"];
  if (opts.httpOnly) parts.push("HttpOnly");
  if (opts.secure) parts.push("Secure");
  if (opts.maxAge !== undefined) parts.push(`Max-Age=${opts.maxAge}`);
  return parts.join("; ");
}

/** Produces the HttpOnly credential Set-Cookie header values. */
export function buildSetAuthCookies(bundle: TokenBundle, secure: boolean): string[] {
  const tokenName = resolveSafeTokenHeaderName(bundle.tokenName);
  const cookies = [
    serializeCookie(AUTH_COOKIE_TOKEN, bundle.accessToken, { httpOnly: true, secure }),
    serializeCookie(AUTH_COOKIE_TOKEN_NAME, tokenName, { httpOnly: true, secure }),
  ];
  if (bundle.refreshToken) {
    cookies.push(
      serializeCookie(AUTH_COOKIE_REFRESH, bundle.refreshToken, { httpOnly: true, secure })
    );
  }
  cookies.push(serializeCookie(AUTH_COOKIE_HAS_SESSION, "1", { httpOnly: false, secure }));
  return cookies;
}

/** Produces Set-Cookie headers that expire every auth cookie. */
export function buildClearAuthCookies(secure: boolean): string[] {
  return [
    AUTH_COOKIE_TOKEN,
    AUTH_COOKIE_TOKEN_NAME,
    AUTH_COOKIE_REFRESH,
    AUTH_COOKIE_HAS_SESSION,
  ].map((name) =>
    serializeCookie(name, "", {
      httpOnly: name !== AUTH_COOKIE_HAS_SESSION,
      secure,
      maxAge: 0,
    })
  );
}

/** Validates that a redirect target is strictly same-origin with no control characters or backslashes. */
export function safeRedirectTarget(raw: string | null | undefined, origin: string): string | null {
  if (!raw) return null;
  if (
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\") ||
    hasControlChar(raw)
  ) {
    return null;
  }
  try {
    const parsed = new URL(raw, origin);
    if (parsed.origin !== origin) return null;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

/** Resolves the browser-facing origin from `X-Forwarded-Host` / `Host` and `X-Forwarded-Proto`. */
export function expectedRequestOrigin(
  headers: IncomingHttpHeaders,
  fallbackOrigin = "http://localhost:3000"
): string {
  const fwdHost = headerString(headers["x-forwarded-host"])?.split(",")[0]?.trim();
  const rawHost = fwdHost || headerString(headers.host)?.trim();
  if (!rawHost) return fallbackOrigin;
  const rawProto = headerString(headers["x-forwarded-proto"])?.split(",")[0]?.trim().toLowerCase();
  const fallbackProto = new URL(fallbackOrigin).protocol.replace(":", "");
  const proto = rawProto === "https" || fallbackProto === "https" ? "https" : "http";
  return `${proto}://${rawHost}`;
}

/** Defense-in-depth CSRF check for mutating BFF routes. */
export function isSameOriginMutation(
  headers: IncomingHttpHeaders,
  fallbackOrigin = "http://localhost:3000"
): boolean {
  const fetchSite = headerString(headers["sec-fetch-site"])?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }
  const origin = headerString(headers.origin)?.trim();
  if (origin) {
    const expected = expectedRequestOrigin(headers, fallbackOrigin);
    if (origin !== expected && origin !== fallbackOrigin) {
      return false;
    }
  }
  return true;
}

export function buildCsp(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: http: https:",
    `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/**
 * Stamps the SPA shell with the per-request nonce and locale. Shared by the
 * production server and the Vite dev plugin so both emit the same nonce that
 * is also present in the CSP response header.
 */
export function stampIndexHtml(
  html: string,
  nonce: string,
  locale: string,
  headHtml?: string
): string {
  let stamped = html.replace(/__CSP_NONCE__/g, nonce);
  if (headHtml !== undefined) {
    stamped = stamped.replace(
      /<!--head:start-->[\s\S]*?<!--head:end-->/,
      `<!--head:start-->
    ${headHtml}
    <!--head:end-->`
    );
  }
  return stamped
    .replace(/<html lang="[^"]*"/, `<html lang="${locale}"`)
    .replace(/<script(?![^>]*\bnonce=)/g, `<script nonce="${nonce}"`);
}

export function applyBaseSecurityHeaders(
  res: ServerResponse,
  opts: { isProd: boolean; csp?: string }
): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (opts.csp) {
    res.setHeader("Content-Security-Policy", opts.csp);
  }
  if (opts.isProd) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
}

export function headerString(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

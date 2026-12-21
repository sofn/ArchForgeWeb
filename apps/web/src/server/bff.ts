import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AI_TRAINING_BOT_PATTERN, AI_TRAINING_BOTS } from "../lib/bots.js";
import { normalizeProxyPath } from "../lib/http/proxy-path.js";
import { rateLimit } from "../lib/http/rate-limit.js";
import { API_BASE, buildAuthHeader, resolveSafeTokenHeaderName } from "../lib/http/shared.js";
import { DEFAULT_LOCALE } from "../lib/routes.js";
import {
  AUTH_COOKIE_REFRESH,
  AUTH_COOKIE_TOKEN,
  AUTH_COOKIE_TOKEN_NAME,
  applyBaseSecurityHeaders,
  buildClearAuthCookies,
  buildSetAuthCookies,
  expectedRequestOrigin,
  headerString,
  isSameOriginMutation,
  parseCookies,
  safeRedirectTarget,
  type TokenBundle,
} from "./security.js";

const API_ORIGIN = new URL(API_BASE).origin;
const API_STRICT_CSP = "default-src 'none'; frame-ancestors 'none'";

const RATE_WINDOW_MS = 60_000;
const LOGIN_LIMIT = 10;
const REGISTER_LIMIT = 5;
const PROXY_LIMIT = 120;
const MAX_BODY_BYTES = 12 * 1024 * 1024; // 12 MB (covers 10 MB image uploads)

/** Single-flight refresh scoped per refreshToken digest so concurrent users never cross-contaminate. */
const refreshInFlightByToken = new Map<string, Promise<TokenBundle | null>>();

function tokenDigest(refreshToken: string): string {
  return createHash("sha256").update(refreshToken).digest("hex");
}

function resolveClientIp(req: IncomingMessage): string {
  const trustedHops = Math.max(0, Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "0", 10) || 0);
  const fwd = headerString(req.headers["x-forwarded-for"]);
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
  return headerString(req.headers["x-real-ip"])?.trim() || req.socket?.remoteAddress || "local";
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string | string[]> = {}
): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  for (const [k, v] of Object.entries(extraHeaders)) {
    res.setHeader(k, v);
  }
  res.end(payload);
}

function sendRedirect(
  res: ServerResponse,
  location: string,
  cookies: string[] = [],
  status = 307
): void {
  res.statusCode = status;
  res.setHeader("Location", location);
  if (cookies.length > 0) {
    res.setHeader("Set-Cookie", cookies);
  }
  res.end();
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new Error("PAYLOAD_TOO_LARGE");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function performRefresh(
  refreshToken: string,
  fallbackTokenName: string
): Promise<TokenBundle | null> {
  try {
    const res = await fetch(`${API_BASE}/web/refresh-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      redirect: "manual",
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as {
      code?: number;
      data?: { accessToken?: string; tokenName?: string; refreshToken?: string };
    } | null;
    if (!json || json.code !== 0 || !json.data?.accessToken) return null;
    return {
      accessToken: json.data.accessToken,
      tokenName: resolveSafeTokenHeaderName(json.data.tokenName || fallbackTokenName),
      refreshToken: json.data.refreshToken ?? refreshToken,
    };
  } catch {
    return null;
  }
}

async function refreshOnce(
  refreshToken: string,
  fallbackTokenName: string
): Promise<TokenBundle | null> {
  const key = tokenDigest(refreshToken);
  let pending = refreshInFlightByToken.get(key);
  if (!pending) {
    pending = performRefresh(refreshToken, fallbackTokenName).finally(() => {
      refreshInFlightByToken.delete(key);
    });
    refreshInFlightByToken.set(key, pending);
  }
  return pending;
}

function constantTimeMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function escapeCdata(value: string): string {
  return value.replace(/]]>/g, "]]]]><![CDATA[>");
}

export interface BffOptions {
  isProd: boolean;
}

/**
 * Handles all server-owned routes (`/api/auth/*`, `/api/proxy/*`, `/api/revalidate`,
 * `/robots.txt`, `/sitemap.xml`, `/rss.xml`) plus the AI training bot fence.
 *
 * Returns `true` when the request was fully handled, `false` to pass through to Vite/static SPA.
 */
export async function handleBffRequest(
  req: IncomingMessage,
  res: ServerResponse,
  opts: BffOptions
): Promise<boolean> {
  const ua = headerString(req.headers["user-agent"]) ?? "";
  if (AI_TRAINING_BOT_PATTERN.test(ua)) {
    res.statusCode = 403;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("Forbidden");
    return true;
  }

  const origin = expectedRequestOrigin(req.headers);
  const url = new URL(req.url ?? "/", origin);
  const pathname = url.pathname;
  const method = (req.method ?? "GET").toUpperCase();
  const isSecureCookie = opts.isProd && origin.startsWith("https://");

  // SEO text/XML surfaces
  if (method === "GET" && pathname === "/robots.txt") {
    applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp: API_STRICT_CSP });
    const lines = [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/",
      ...AI_TRAINING_BOTS.flatMap((bot) => ["", `User-agent: ${bot}`, "Disallow: /"]),
      "",
      `Sitemap: ${origin}/sitemap.xml`,
    ];
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(lines.join("\n"));
    return true;
  }

  if (method === "GET" && pathname === "/sitemap.xml") {
    applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp: API_STRICT_CSP });
    const urls = [`${origin}/en`, `${origin}/zh`, `${origin}/en/articles`, `${origin}/zh/articles`];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${escapeXml(u)}</loc></url>`)
      .join("\n")}\n</urlset>`;
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.end(xml);
    return true;
  }

  if (method === "GET" && pathname === "/rss.xml") {
    applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp: API_STRICT_CSP });
    const locale = url.searchParams.get("locale") === "zh" ? "zh" : "en";
    let itemsXml = "";
    try {
      const upstream = await fetch(`${API_BASE}/web/articles?currentPage=1&pageSize=20`);
      if (upstream.ok) {
        const json = (await upstream.json()) as {
          code?: number;
          data?: {
            list?: Array<{ title?: string; slug?: string; summary?: string; publishTime?: string }>;
          };
        };
        const list = json.code === 0 ? (json.data?.list ?? []) : [];
        itemsXml = list
          .map(
            (a) =>
              `    <item>\n      <title>${escapeXml(a.title ?? "")}</title>\n      <link>${escapeXml(
                `${origin}/${locale}/articles/${encodeURIComponent(a.slug ?? "")}`
              )}</link>\n      <description><![CDATA[${escapeCdata(a.summary ?? "")}]]></description>\n    </item>`
          )
          .join("\n");
      }
    } catch {
      // Return empty feed if backend unreachable
    }
    const rss = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>ArchForgeWeb</title>\n    <link>${escapeXml(origin)}</link>\n    <description>Latest articles from ArchForgeWeb</description>\n${itemsXml}\n  </channel>\n</rss>`;
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/rss+xml; charset=utf-8");
    res.end(rss);
    return true;
  }

  if (!pathname.startsWith("/api/")) {
    return false;
  }

  applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp: API_STRICT_CSP });

  // Auth: POST /api/auth/login
  if (pathname === "/api/auth/login" && method === "POST") {
    if (!isSameOriginMutation(req.headers, origin)) {
      sendJson(res, 403, { code: 403, message: "Forbidden" });
      return true;
    }
    if (!rateLimit(`login:${resolveClientIp(req)}`, LOGIN_LIMIT, RATE_WINDOW_MS)) {
      sendJson(res, 429, { code: 429, message: "Too many requests" }, { "Retry-After": "60" });
      return true;
    }
    let body: { username?: string; password?: string };
    try {
      body = JSON.parse((await readBody(req)).toString("utf8")) as {
        username?: string;
        password?: string;
      };
    } catch {
      sendJson(res, 400, { code: 400, message: "Invalid JSON body" });
      return true;
    }
    if (!body.username || !body.password) {
      sendJson(res, 400, { code: 400, message: "username and password are required" });
      return true;
    }
    try {
      const upstream = await fetch(`${API_BASE}/web/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: body.username, password: body.password }),
        redirect: "manual",
      });
      const json = (await upstream.json().catch(() => null)) as {
        code?: number;
        message?: string;
        detail?: string;
        data?: {
          accessToken?: string;
          tokenName?: string;
          refreshToken?: string;
          userId?: number;
          username?: string;
          nickname?: string;
          avatar?: string;
        };
      } | null;
      if (!json || json.code !== 0 || !json.data?.accessToken) {
        sendJson(res, upstream.ok ? 401 : upstream.status, {
          code: json?.code ?? upstream.status,
          message: json?.message ?? json?.detail ?? "Login failed",
        });
        return true;
      }
      const { accessToken, tokenName, refreshToken, userId, username, nickname, avatar } =
        json.data;
      sendJson(
        res,
        200,
        { code: 0, message: "ok", data: { userId, username, nickname, avatar } },
        {
          "Set-Cookie": buildSetAuthCookies(
            { accessToken, tokenName, refreshToken },
            isSecureCookie
          ),
        }
      );
      return true;
    } catch {
      sendJson(res, 502, { code: 502, message: "Backend unreachable" });
      return true;
    }
  }

  // Auth: POST /api/auth/register
  if (pathname === "/api/auth/register" && method === "POST") {
    if (!isSameOriginMutation(req.headers, origin)) {
      sendJson(res, 403, { code: 403, message: "Forbidden" });
      return true;
    }
    if (!rateLimit(`register:${resolveClientIp(req)}`, REGISTER_LIMIT, RATE_WINDOW_MS)) {
      sendJson(res, 429, { code: 429, message: "Too many requests" }, { "Retry-After": "60" });
      return true;
    }
    let body: Record<string, unknown>;
    try {
      body = JSON.parse((await readBody(req)).toString("utf8")) as Record<string, unknown>;
    } catch {
      sendJson(res, 400, { code: 400, message: "Invalid JSON body" });
      return true;
    }
    try {
      const upstream = await fetch(`${API_BASE}/web/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        redirect: "manual",
      });
      const json = (await upstream.json().catch(() => null)) as {
        code?: number;
        message?: string;
        detail?: string;
        data?: {
          accessToken?: string;
          tokenName?: string;
          refreshToken?: string;
          userId?: number;
          username?: string;
          nickname?: string;
          avatar?: string;
        };
      } | null;
      if (!json || json.code !== 0 || !json.data?.accessToken) {
        sendJson(res, upstream.ok ? 400 : upstream.status, {
          code: json?.code ?? upstream.status,
          message: json?.message ?? json?.detail ?? "Registration failed",
        });
        return true;
      }
      const { accessToken, tokenName, refreshToken, userId, username, nickname, avatar } =
        json.data;
      sendJson(
        res,
        200,
        { code: 0, message: "ok", data: { userId, username, nickname, avatar } },
        {
          "Set-Cookie": buildSetAuthCookies(
            { accessToken, tokenName, refreshToken },
            isSecureCookie
          ),
        }
      );
      return true;
    } catch {
      sendJson(res, 502, { code: 502, message: "Backend unreachable" });
      return true;
    }
  }

  // Auth: POST/GET /api/auth/logout
  if (pathname === "/api/auth/logout") {
    if (method === "POST") {
      if (!isSameOriginMutation(req.headers, origin)) {
        sendJson(res, 403, { code: 403, message: "Forbidden" });
        return true;
      }
      const cookies = parseCookies(headerString(req.headers.cookie));
      const token = cookies[AUTH_COOKIE_TOKEN];
      const tokenName = resolveSafeTokenHeaderName(cookies[AUTH_COOKIE_TOKEN_NAME]);
      const refreshToken = cookies[AUTH_COOKIE_REFRESH];
      if (token || refreshToken) {
        try {
          await fetch(`${API_BASE}/web/logout`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { [tokenName]: buildAuthHeader(token, tokenName) } : {}),
            },
            body: JSON.stringify(refreshToken ? { refreshToken } : {}),
            redirect: "manual",
          });
        } catch {
          // Best-effort backend revocation
        }
      }
      sendJson(
        res,
        200,
        { code: 0, message: "ok", data: true },
        { "Set-Cookie": buildClearAuthCookies(isSecureCookie) }
      );
      return true;
    }
    if (method === "GET") {
      const target = safeRedirectTarget(url.searchParams.get("redirect"), origin);
      const clearCookies = buildClearAuthCookies(isSecureCookie);
      if (target) {
        sendRedirect(res, new URL(target, origin).toString(), clearCookies);
      } else {
        sendJson(
          res,
          200,
          { code: 0, message: "ok", data: true },
          { "Set-Cookie": clearCookies }
        );
      }
      return true;
    }
  }

  // Auth: GET /api/auth/refresh
  if (pathname === "/api/auth/refresh" && method === "GET") {
    const target =
      safeRedirectTarget(url.searchParams.get("redirect"), origin) ?? `/${DEFAULT_LOCALE}`;
    const loginTarget =
      safeRedirectTarget(url.searchParams.get("login"), origin) ?? `/${DEFAULT_LOCALE}/login`;
    const cookies = parseCookies(headerString(req.headers.cookie));
    const refreshToken = cookies[AUTH_COOKIE_REFRESH];
    if (!refreshToken) {
      sendRedirect(
        res,
        new URL(loginTarget, origin).toString(),
        buildClearAuthCookies(isSecureCookie)
      );
      return true;
    }
    const rotated = await refreshOnce(
      refreshToken,
      resolveSafeTokenHeaderName(cookies[AUTH_COOKIE_TOKEN_NAME])
    );
    if (rotated) {
      sendRedirect(
        res,
        new URL(target, origin).toString(),
        buildSetAuthCookies(rotated, isSecureCookie)
      );
    } else {
      sendRedirect(
        res,
        new URL(loginTarget, origin).toString(),
        buildClearAuthCookies(isSecureCookie)
      );
    }
    return true;
  }

  // Webhook: POST /api/revalidate (header-only + constant-time compare)
  if (pathname === "/api/revalidate" && method === "POST") {
    const expected = process.env.REVALIDATE_SECRET;
    const authHeader = headerString(req.headers.authorization);
    const bearerMatch = authHeader ? /^Bearer\s+(.+)$/i.exec(authHeader.trim()) : null;
    const provided =
      bearerMatch?.[1]?.trim() || headerString(req.headers["x-revalidate-secret"])?.trim() || null;
    if (!expected || !provided || !constantTimeMatch(provided, expected)) {
      sendJson(res, 401, { error: "unauthorized" });
      return true;
    }
    sendJson(res, 200, { revalidated: true, now: Date.now() });
    return true;
  }

  // Same-origin API proxy: /api/proxy/*
  if (pathname.startsWith("/api/proxy/")) {
    if (method !== "GET" && method !== "HEAD" && !isSameOriginMutation(req.headers, origin)) {
      sendJson(res, 403, { code: 403, message: "Forbidden" });
      return true;
    }
    const normalized = normalizeProxyPath(pathname);
    if (!normalized.ok) {
      sendJson(res, normalized.status, {
        code: normalized.status,
        message: normalized.status === 400 ? "Bad request" : "Not found",
      });
      return true;
    }
    if (!rateLimit(`proxy:${resolveClientIp(req)}`, PROXY_LIMIT, RATE_WINDOW_MS)) {
      sendJson(res, 429, { code: 429, message: "Too many requests" }, { "Retry-After": "60" });
      return true;
    }

    const cookies = parseCookies(headerString(req.headers.cookie));
    const token = cookies[AUTH_COOKIE_TOKEN];
    const tokenName = resolveSafeTokenHeaderName(cookies[AUTH_COOKIE_TOKEN_NAME]);

    const headers: Record<string, string> = {};
    const contentType = headerString(req.headers["content-type"]);
    if (contentType) headers["Content-Type"] = contentType;
    if (token) headers[tokenName] = buildAuthHeader(token, tokenName);

    const targetUrl = new URL(`/${normalized.encodedPath}${url.search}`, API_BASE);
    if (targetUrl.origin !== API_ORIGIN) {
      sendJson(res, 400, { code: 400, message: "Bad request" });
      return true;
    }

    let bodyBytes: Uint8Array | undefined;
    if (method !== "GET" && method !== "HEAD") {
      try {
        bodyBytes = new Uint8Array(await readBody(req));
      } catch {
        sendJson(res, 413, { code: 413, message: "Payload too large" });
        return true;
      }
    }

    try {
      let upstream = await fetch(targetUrl, {
        method,
        headers,
        body: bodyBytes ? Buffer.from(bodyBytes) : undefined,
        redirect: "manual",
      });
      let rotated: TokenBundle | null = null;

      if (upstream.status === 401 && token) {
        const refreshToken = cookies[AUTH_COOKIE_REFRESH];
        if (refreshToken) {
          rotated = await refreshOnce(refreshToken, tokenName);
          if (rotated) {
            const nextHeader = resolveSafeTokenHeaderName(rotated.tokenName || tokenName);
            delete headers[tokenName];
            headers[nextHeader] = buildAuthHeader(rotated.accessToken, nextHeader);
            upstream = await fetch(targetUrl, {
              method,
              headers,
              body: bodyBytes ? Buffer.from(bodyBytes) : undefined,
              redirect: "manual",
            });
          }
        }
      }

      res.statusCode = upstream.status;
      const upstreamContentType = upstream.headers.get("content-type");
      if (upstreamContentType) res.setHeader("Content-Type", upstreamContentType);
      if (rotated) {
        res.setHeader("Set-Cookie", buildSetAuthCookies(rotated, isSecureCookie));
      }
      const responseBuffer = Buffer.from(await upstream.arrayBuffer());
      res.end(responseBuffer);
      return true;
    } catch {
      sendJson(res, 502, { code: 502, message: "Backend unreachable" });
      return true;
    }
  }

  sendJson(res, 404, { code: 404, message: "Not found" });
  return true;
}

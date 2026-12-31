import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { AI_TRAINING_BOT_PATTERN, AI_TRAINING_BOTS } from "../lib/bots.js";
import { normalizeProxyPath } from "../lib/http/proxy-path.js";
import { rateLimit } from "../lib/http/rate-limit.js";
import { API_BASE, buildAuthHeader, resolveSafeTokenHeaderName } from "../lib/http/shared.js";
import { DEFAULT_LOCALE } from "../lib/routes.js";
import {
  renderSitemap,
  stripTrailingSlashes,
  type ArticleLookup,
  type ArticleMeta,
} from "./head.js";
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

/**
 * Resolves the client address used for rate-limit buckets. With the default
 * TRUSTED_PROXY_HOPS=0 only the socket address is trusted; X-Forwarded-For is
 * client-writable and ignored until a proxy hop is explicitly declared.
 */
export function resolveClientIp(req: IncomingMessage): string {
  const socketIp = req.socket?.remoteAddress || "local";
  const trustedHops = Math.max(0, Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "0", 10) || 0);
  if (trustedHops === 0) return socketIp;
  const hops = (headerString(req.headers["x-forwarded-for"]) ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return hops[hops.length - trustedHops] ?? socketIp;
}

const DEFAULT_UPSTREAM_TIMEOUT_MS = 15_000;

function upstreamTimeoutMs(): number {
  const parsed = Number.parseInt(process.env.UPSTREAM_TIMEOUT_MS ?? "", 10);
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : DEFAULT_UPSTREAM_TIMEOUT_MS;
}

/**
 * The only path to the backend: attaches the visitor address, never follows
 * redirects, and bounds every call with a timeout. Logs method and path only
 * (never query strings or bodies).
 */
export async function upstreamFetch(
  req: IncomingMessage,
  target: string | URL,
  init: RequestInit = {}
): Promise<Response> {
  const pathname = new URL(String(target)).pathname;
  try {
    return await fetch(target, {
      ...init,
      headers: {
        ...((init.headers as Record<string, string> | undefined) ?? {}),
        "X-Forwarded-For": resolveClientIp(req),
      },
      redirect: "manual",
      signal: AbortSignal.timeout(upstreamTimeoutMs()),
    });
  } catch (err) {
    const method = (init.method ?? "GET").toUpperCase();
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[archforge-web] upstream ${method} ${pathname} failed: ${reason}`);
    throw err;
  }
}

function upstreamFailureStatus(err: unknown): number {
  return err instanceof Error && err.name === "TimeoutError" ? 504 : 502;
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

const AUTH_BODY_BYTES = 64 * 1024;

async function readBody(req: IncomingMessage, maxBytes: number = MAX_BODY_BYTES): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error("PAYLOAD_TOO_LARGE");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function performRefresh(
  req: IncomingMessage,
  refreshToken: string,
  fallbackTokenName: string
): Promise<TokenBundle | null> {
  try {
    const res = await upstreamFetch(req, `${API_BASE}/web/refresh-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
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
  req: IncomingMessage,
  refreshToken: string,
  fallbackTokenName: string
): Promise<TokenBundle | null> {
  const key = tokenDigest(refreshToken);
  let pending = refreshInFlightByToken.get(key);
  if (!pending) {
    pending = performRefresh(req, refreshToken, fallbackTokenName).finally(() => {
      refreshInFlightByToken.delete(key);
    });
    refreshInFlightByToken.set(key, pending);
  }
  return pending;
}

export function publicSiteOrigin(fallback: string): string {
  const configured = process.env.SITE_URL?.trim();
  return configured ? stripTrailingSlashes(configured) : fallback;
}

interface CachedArticleHead {
  value: ArticleMeta | null;
  expiresAt: number;
}

const ARTICLE_HEAD_TTL_MS = 60_000;
const ARTICLE_HEAD_CACHE_LIMIT = 500;
const ARTICLE_LOOKUP_LIMIT = 60;
const articleHeadCache = new Map<string, CachedArticleHead>();

function readArticleCache(slug: string): ArticleMeta | null | undefined {
  const entry = articleHeadCache.get(slug);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    articleHeadCache.delete(slug);
    return undefined;
  }
  return entry.value;
}

function writeArticleCache(slug: string, value: ArticleMeta | null): void {
  if (articleHeadCache.has(slug)) articleHeadCache.delete(slug);
  articleHeadCache.set(slug, { value, expiresAt: Date.now() + ARTICLE_HEAD_TTL_MS });
  while (articleHeadCache.size > ARTICLE_HEAD_CACHE_LIMIT) {
    const oldest = articleHeadCache.keys().next().value;
    if (oldest === undefined) break;
    articleHeadCache.delete(oldest);
  }
}

async function fetchArticleMeta(
  req: IncomingMessage,
  slug: string
): Promise<ArticleMeta | null | undefined> {
  const cached = readArticleCache(slug);
  if (cached !== undefined) return cached;
  if (!rateLimit(`article-head:${resolveClientIp(req)}`, ARTICLE_LOOKUP_LIMIT, RATE_WINDOW_MS)) {
    return undefined;
  }
  try {
    const upstream = await upstreamFetch(
      req,
      `${API_BASE}/web/articles/${encodeURIComponent(slug)}`
    );
    if (upstream.status === 404) {
      writeArticleCache(slug, null);
      return null;
    }
    if (!upstream.ok) return undefined;
    const json = (await upstream.json().catch(() => null)) as {
      code?: number;
      data?: {
        title?: unknown;
        summary?: unknown;
        slug?: unknown;
        publishTime?: unknown;
        coverImageUrl?: unknown;
      } | null;
    } | null;
    if (!json || typeof json !== "object") return undefined;
    if (json.code === 404) {
      writeArticleCache(slug, null);
      return null;
    }
    if (json.code !== 0) return undefined;
    const data = json.data;
    if (!data) {
      writeArticleCache(slug, null);
      return null;
    }
    const meta: ArticleMeta = {
      title: typeof data.title === "string" ? data.title : "",
      summary: typeof data.summary === "string" ? data.summary : "",
      slug: typeof data.slug === "string" ? data.slug : slug,
      ...(typeof data.publishTime === "string" ? { publishTime: data.publishTime } : {}),
      ...(typeof data.coverImageUrl === "string" ? { coverImageUrl: data.coverImageUrl } : {}),
    };
    writeArticleCache(slug, meta);
    return meta;
  } catch {
    return undefined;
  }
}

/** Binds the cached, rate-limited article lookup to one request. */
export function articleLookup(req: IncomingMessage): ArticleLookup {
  return (slug: string) => fetchArticleMeta(req, slug);
}

const SITEMAP_PAGE_SIZE = 100;
const SITEMAP_TTL_MS = 10 * 60_000;
let sitemapCache: { slugs: string[]; expiresAt: number } | null = null;

/** Test hook: drops the cached sitemap article list. */
export function resetSitemapCacheForTest(): void {
  sitemapCache = null;
}

async function loadSitemapPage(
  req: IncomingMessage,
  page: number
): Promise<Array<{ slug?: string }>> {
  const upstream = await upstreamFetch(
    req,
    `${API_BASE}/web/articles?currentPage=${page}&pageSize=${SITEMAP_PAGE_SIZE}`
  );
  if (!upstream.ok) throw new Error(`sitemap upstream status ${upstream.status}`);
  const json = (await upstream.json()) as {
    code?: number;
    data?: { list?: Array<{ slug?: string }> } | null;
  };
  if (json.code !== 0) throw new Error("sitemap upstream error");
  return json.data?.list ?? [];
}

async function loadSitemapSlugs(req: IncomingMessage): Promise<string[]> {
  const slugs: string[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const list = await loadSitemapPage(req, page);
    if (!Array.isArray(list) || list.length === 0) break;
    for (const item of list) {
      const slug = item?.slug;
      if (slug) slugs.push(slug);
    }
    if (list.length < SITEMAP_PAGE_SIZE) break;
  }
  return slugs;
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
 * Handles all server-owned routes (`/api/auth/*`, `/api/proxy/*`,
 * `/robots.txt`, `/sitemap.xml`, `/rss.xml`) plus the AI training bot fence.
 *
 * Returns `true` when the request was fully handled, `false` to pass through to Vite/static SPA.
 */
export async function handleBffRequest(
  req: IncomingMessage,
  res: ServerResponse,
  opts: BffOptions
): Promise<boolean> {
  const origin = expectedRequestOrigin(req.headers);
  const url = new URL(req.url ?? "/", origin);
  const pathname = url.pathname;
  const method = (req.method ?? "GET").toUpperCase();

  if ((method === "GET" || method === "HEAD") && pathname === "/healthz") {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(method === "HEAD" ? undefined : "ok");
    return true;
  }

  const ua = headerString(req.headers["user-agent"]) ?? "";
  if (AI_TRAINING_BOT_PATTERN.test(ua)) {
    res.statusCode = 403;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("Forbidden");
    return true;
  }

  const isSecureCookie = opts.isProd && origin.startsWith("https://");
  const site = publicSiteOrigin(origin);

  // SEO text/XML surfaces
  if (method === "GET" && pathname === "/robots.txt") {
    applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp: API_STRICT_CSP });
    const lines = [
      "User-agent: *",
      "Allow: /",
      "Disallow: /api/",
      ...AI_TRAINING_BOTS.flatMap((bot) => ["", `User-agent: ${bot}`, "Disallow: /"]),
      "",
      `Sitemap: ${site}/sitemap.xml`,
    ];
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(lines.join("\n"));
    return true;
  }

  if (method === "GET" && pathname === "/sitemap.xml") {
    applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp: API_STRICT_CSP });
    let slugs: string[] | null =
      sitemapCache && sitemapCache.expiresAt > Date.now() ? sitemapCache.slugs : null;
    if (slugs === null) {
      try {
        slugs = await loadSitemapSlugs(req);
        sitemapCache = { slugs, expiresAt: Date.now() + SITEMAP_TTL_MS };
      } catch {
        slugs = [];
      }
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.end(renderSitemap(site, slugs));
    return true;
  }

  if (method === "GET" && pathname === "/rss.xml") {
    applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp: API_STRICT_CSP });
    const locale = url.searchParams.get("locale") === "zh" ? "zh" : "en";
    let itemsXml = "";
    try {
      const upstream = await upstreamFetch(
        req,
        `${API_BASE}/web/articles?currentPage=1&pageSize=20`
      );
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
                `${site}/${locale}/articles/${encodeURIComponent(a.slug ?? "")}`
              )}</link>\n      <description><![CDATA[${escapeCdata(a.summary ?? "")}]]></description>\n    </item>`
          )
          .join("\n");
      }
    } catch {
      // Return empty feed if backend unreachable
    }
    const rss = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>ArchForgeWeb</title>\n    <link>${escapeXml(site)}</link>\n    <description>Latest articles from ArchForgeWeb</description>\n${itemsXml}\n  </channel>\n</rss>`;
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
      body = JSON.parse((await readBody(req, AUTH_BODY_BYTES)).toString("utf8")) as {
        username?: string;
        password?: string;
      };
    } catch (err) {
      if (err instanceof Error && err.message === "PAYLOAD_TOO_LARGE") {
        sendJson(res, 413, { code: 413, message: "Payload too large" });
      } else {
        sendJson(res, 400, { code: 400, message: "Invalid JSON body" });
      }
      return true;
    }
    if (!body.username || !body.password) {
      sendJson(res, 400, { code: 400, message: "username and password are required" });
      return true;
    }
    try {
      const upstream = await upstreamFetch(req, `${API_BASE}/web/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: body.username, password: body.password }),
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
          passwordChangeRequired?: boolean;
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
        {
          code: 0,
          message: "ok",
          data: {
            userId,
            username,
            nickname,
            avatar,
            passwordChangeRequired: json.data.passwordChangeRequired === true,
          },
        },
        {
          "Set-Cookie": buildSetAuthCookies(
            { accessToken, tokenName, refreshToken },
            isSecureCookie
          ),
        }
      );
      return true;
    } catch (err) {
      sendJson(res, upstreamFailureStatus(err), {
        code: upstreamFailureStatus(err),
        message: upstreamFailureStatus(err) === 504 ? "Backend timeout" : "Backend unreachable",
      });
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
      body = JSON.parse((await readBody(req, AUTH_BODY_BYTES)).toString("utf8")) as Record<
        string,
        unknown
      >;
    } catch (err) {
      if (err instanceof Error && err.message === "PAYLOAD_TOO_LARGE") {
        sendJson(res, 413, { code: 413, message: "Payload too large" });
      } else {
        sendJson(res, 400, { code: 400, message: "Invalid JSON body" });
      }
      return true;
    }
    try {
      const upstream = await upstreamFetch(req, `${API_BASE}/web/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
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
          passwordChangeRequired?: boolean;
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
        {
          code: 0,
          message: "ok",
          data: {
            userId,
            username,
            nickname,
            avatar,
            passwordChangeRequired: json.data.passwordChangeRequired === true,
          },
        },
        {
          "Set-Cookie": buildSetAuthCookies(
            { accessToken, tokenName, refreshToken },
            isSecureCookie
          ),
        }
      );
      return true;
    } catch (err) {
      sendJson(res, upstreamFailureStatus(err), {
        code: upstreamFailureStatus(err),
        message: upstreamFailureStatus(err) === 504 ? "Backend timeout" : "Backend unreachable",
      });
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
          await upstreamFetch(req, `${API_BASE}/web/logout`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { [tokenName]: buildAuthHeader(token, tokenName) } : {}),
            },
            body: JSON.stringify(refreshToken ? { refreshToken } : {}),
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
        sendJson(res, 200, { code: 0, message: "ok", data: true }, { "Set-Cookie": clearCookies });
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
      req,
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
    // The one extra client header the proxy lets through: a one-time token for a retry-safe create
    // (server-web @Idempotent). Only a UUID-shaped value, so it cannot smuggle anything else.
    const idempotencyToken = headerString(req.headers["x-idempotent-token"]);
    if (idempotencyToken && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(idempotencyToken)) {
      headers["X-Idempotent-Token"] = idempotencyToken;
    }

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
      let upstream = await upstreamFetch(req, targetUrl, {
        method,
        headers,
        body: bodyBytes ? Buffer.from(bodyBytes) : undefined,
      });
      let rotated: TokenBundle | null = null;

      if (upstream.status === 401 && token) {
        const refreshToken = cookies[AUTH_COOKIE_REFRESH];
        if (refreshToken) {
          rotated = await refreshOnce(req, refreshToken, tokenName);
          if (rotated) {
            const nextHeader = resolveSafeTokenHeaderName(rotated.tokenName || tokenName);
            delete headers[tokenName];
            headers[nextHeader] = buildAuthHeader(rotated.accessToken, nextHeader);
            upstream = await upstreamFetch(req, targetUrl, {
              method,
              headers,
              body: bodyBytes ? Buffer.from(bodyBytes) : undefined,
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
      if (
        method === "POST" &&
        normalized.normalizedPath === "web/user/change-password" &&
        upstream.ok
      ) {
        try {
          const result = JSON.parse(responseBuffer.toString("utf8")) as {
            code?: number;
            data?: unknown;
          };
          if (result.code === 0 && result.data === true) {
            res.setHeader("Set-Cookie", buildClearAuthCookies(isSecureCookie));
          }
        } catch {
          // Preserve an unparseable upstream response; it cannot confirm a password change.
        }
      }
      res.end(responseBuffer);
      return true;
    } catch (err) {
      sendJson(res, upstreamFailureStatus(err), {
        code: upstreamFailureStatus(err),
        message: upstreamFailureStatus(err) === 504 ? "Backend timeout" : "Backend unreachable",
      });
      return true;
    }
  }

  sendJson(res, 404, { code: 404, message: "Not found" });
  return true;
}

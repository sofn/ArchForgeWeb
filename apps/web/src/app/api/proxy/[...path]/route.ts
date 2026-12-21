import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { API_BASE, buildAuthHeader, resolveSafeTokenHeaderName } from "@/lib/http/shared";
import { normalizeProxyPath } from "@/lib/http/proxy-path";
import {
  AUTH_COOKIE_REFRESH,
  AUTH_COOKIE_TOKEN,
  AUTH_COOKIE_TOKEN_NAME,
  setAuthCookies,
  type TokenBundle,
} from "@/lib/http/auth-cookies";
import { clientIp, rateLimit, tooManyRequests } from "@/lib/http/rate-limit";
import { isSameOriginMutation } from "@/lib/http/origin-check";

/**
 * Same-origin API proxy (BFF). Browser code talks to `/api/proxy/web/...`
 * and NEVER touches the backend origin or the credentials directly:
 *
 *   browser → /api/proxy/* (cookies, same-origin) → Authorization header → API_BASE
 *
 * 401 handling: single-flight refresh scoped strictly to the caller's own
 * refresh token hash (never shared across users), then a single retry with
 * the request-local rotated token bundle.
 *
 * Path policy: only normalized `web/...` paths are forwarded, and auth
 * endpoints remain blocked so raw tokens never appear in proxied responses.
 */

const RATE_LIMIT = 120;
const RATE_WINDOW_MS = 60_000;

const API_ORIGIN = new URL(API_BASE).origin;

/** Single-flight refresh scoped per refreshToken digest so concurrent users never cross-contaminate. */
const refreshInFlightByToken = new Map<string, Promise<TokenBundle | null>>();

function tokenDigest(refreshToken: string): string {
  return createHash("sha256").update(refreshToken).digest("hex");
}

async function performRefresh(refreshToken: string, fallbackTokenName: string): Promise<TokenBundle | null> {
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

async function refreshOnce(refreshToken: string, fallbackTokenName: string): Promise<TokenBundle | null> {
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

async function forward(request: NextRequest, method: string): Promise<Response> {
  if (method !== "GET" && method !== "HEAD" && !isSameOriginMutation(request)) {
    return NextResponse.json({ code: 403, message: "Forbidden" }, { status: 403 });
  }
  const normalized = normalizeProxyPath(request.nextUrl.pathname);
  if (!normalized.ok) {
    return NextResponse.json(
      { code: normalized.status, message: normalized.status === 400 ? "Bad request" : "Not found" },
      { status: normalized.status }
    );
  }
  if (!rateLimit(`proxy:${clientIp(request)}`, RATE_LIMIT, RATE_WINDOW_MS)) {
    return tooManyRequests(60);
  }

  const token = request.cookies.get(AUTH_COOKIE_TOKEN)?.value;
  const tokenName = resolveSafeTokenHeaderName(request.cookies.get(AUTH_COOKIE_TOKEN_NAME)?.value);

  const headers: Record<string, string> = {};
  const contentType = request.headers.get("content-type");
  if (contentType) headers["Content-Type"] = contentType;
  if (token) headers[tokenName] = buildAuthHeader(token, tokenName);

  const targetUrl = new URL(`/${normalized.encodedPath}${request.nextUrl.search}`, API_BASE);
  if (targetUrl.origin !== API_ORIGIN) {
    return NextResponse.json({ code: 400, message: "Bad request" }, { status: 400 });
  }
  const hasBody = method !== "GET" && method !== "HEAD";
  const body = hasBody ? await request.arrayBuffer() : undefined;

  let res = await fetch(targetUrl, { method, headers, body, redirect: "manual" });
  let rotated: TokenBundle | null = null;

  if (res.status === 401 && token) {
    const refreshToken = request.cookies.get(AUTH_COOKIE_REFRESH)?.value;
    if (refreshToken) {
      rotated = await refreshOnce(refreshToken, tokenName);
      if (rotated) {
        const nextHeaderName = resolveSafeTokenHeaderName(rotated.tokenName || tokenName);
        delete headers[tokenName];
        headers[nextHeaderName] = buildAuthHeader(rotated.accessToken, nextHeaderName);
        res = await fetch(targetUrl, { method, headers, body, redirect: "manual" });
      }
    }
  }

  const responseHeaders = new Headers();
  const resContentType = res.headers.get("content-type");
  if (resContentType) responseHeaders.set("Content-Type", resContentType);
  // Backend Set-Cookie (if any) is deliberately dropped: cookies are owned here.
  const response = new NextResponse(res.body, { status: res.status, headers: responseHeaders });
  if (rotated) {
    setAuthCookies(response, rotated);
  }
  return response;
}

export async function GET(request: NextRequest) {
  return forward(request, "GET");
}
export async function POST(request: NextRequest) {
  return forward(request, "POST");
}
export async function PUT(request: NextRequest) {
  return forward(request, "PUT");
}
export async function PATCH(request: NextRequest) {
  return forward(request, "PATCH");
}
export async function DELETE(request: NextRequest) {
  return forward(request, "DELETE");
}

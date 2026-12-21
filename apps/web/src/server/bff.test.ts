import { EventEmitter } from "node:events";
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeProxyPath } from "@/lib/http/proxy-path";
import {
  clientIp,
  getRateLimitBucketCountForTest,
  rateLimit,
  resetRateLimitBucketsForTest,
} from "@/lib/http/rate-limit";
import { resolveSafeTokenHeaderName } from "@/lib/http/shared";
import { handleBffRequest } from "@/server/bff";
import { buildCsp, isSameOriginMutation, safeRedirectTarget } from "@/server/security";

function createMockReqRes(opts: {
  method?: string;
  url: string;
  headers?: IncomingHttpHeaders;
  body?: string;
}) {
  const req = new EventEmitter() as IncomingMessage & {
    [Symbol.asyncIterator]: () => AsyncGenerator<Buffer, void, unknown>;
  };
  req.method = opts.method ?? "GET";
  req.url = opts.url;
  req.headers = { host: "localhost:3000", ...opts.headers };
  req.socket = { remoteAddress: "127.0.0.1" } as IncomingMessage["socket"];
  req[Symbol.asyncIterator] = async function* () {
    if (opts.body !== undefined) {
      yield Buffer.from(opts.body, "utf8");
    }
  };

  const headersMap = new Map<string, string | string[]>();
  let bodyBuf = Buffer.alloc(0);
  const resObj = {
    statusCode: 200,
    headersSent: false,
    setHeader(name: string, val: string | string[]) {
      headersMap.set(name.toLowerCase(), val);
    },
    getHeader(name: string) {
      return headersMap.get(name.toLowerCase());
    },
    end(chunk?: string | Buffer) {
      if (chunk) {
        bodyBuf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
      }
      resObj.headersSent = true;
    },
  };
  const res = resObj as unknown as ServerResponse;

  return {
    req,
    res,
    getStatus: () => res.statusCode,
    getHeader: (name: string) => headersMap.get(name.toLowerCase()),
    getText: () => bodyBuf.toString("utf8"),
    getJson: () => JSON.parse(bodyBuf.toString("utf8")),
  };
}

describe("proxy path normalization & header allowlist", () => {
  it("allows normalized web/* paths and blocks non-web / traversal / auth endpoints", () => {
    expect(normalizeProxyPath("/api/proxy/web/articles/hello-world")).toEqual({
      ok: true,
      normalizedPath: "web/articles/hello-world",
      encodedPath: "web/articles/hello-world",
    });
    expect(normalizeProxyPath("/api/proxy/actuator/health")).toEqual({ ok: false, status: 404 });
    expect(normalizeProxyPath("/api/proxy/web/login")).toEqual({ ok: false, status: 404 });
    expect(normalizeProxyPath("/api/proxy/web/login/")).toEqual({ ok: false, status: 400 });
    expect(normalizeProxyPath("/api/proxy/web/%2e%2e/actuator")).toEqual({
      ok: false,
      status: 400,
    });
    expect(normalizeProxyPath("/api/proxy/web/%E0%A4%A")).toEqual({ ok: false, status: 400 });
  });

  it("restricts tokenName to known sa-token headers", () => {
    expect(resolveSafeTokenHeaderName("Authorization")).toBe("Authorization");
    expect(resolveSafeTokenHeaderName("satoken")).toBe("satoken");
    expect(resolveSafeTokenHeaderName("X-Forwarded-For")).toBe("Authorization");
    expect(resolveSafeTokenHeaderName("Host")).toBe("Authorization");
  });
});

describe("security helpers (redirect, origin, CSP, rate-limit)", () => {
  beforeEach(() => {
    resetRateLimitBucketsForTest();
  });

  it("rejects control characters and cross-origin URLs in safeRedirectTarget", () => {
    const origin = "https://web.example.com";
    expect(safeRedirectTarget("/zh/login?next=1", origin)).toBe("/zh/login?next=1");
    expect(safeRedirectTarget("/\t/evil.example", origin)).toBeNull();
    expect(safeRedirectTarget("//evil.example", origin)).toBeNull();
    expect(safeRedirectTarget("/\\evil.example", origin)).toBeNull();
  });

  it("validates same-origin mutations including reverse-proxy Host headers", () => {
    expect(
      isSameOriginMutation({ host: "web.example.com", origin: "https://evil.example.com" })
    ).toBe(false);
    expect(
      isSameOriginMutation({ host: "web.example.com", "sec-fetch-site": "same-site" })
    ).toBe(false);
    expect(
      isSameOriginMutation({
        host: "127.0.0.1:3000",
        origin: "http://127.0.0.1:3000",
        "sec-fetch-site": "same-origin",
      })
    ).toBe(true);
  });

  it("builds strict nonce CSP without unsafe-inline or unsafe-eval in production", () => {
    const prodCsp = buildCsp("abc123", false);
    expect(prodCsp).toContain("'nonce-abc123'");
    expect(prodCsp).toContain("'strict-dynamic'");
    expect(prodCsp).not.toContain("'unsafe-eval'");
    expect(prodCsp).toContain("frame-ancestors 'none'");
  });

  it("uses rightmost proxy IP and enforces hard rate-limit key ceiling", () => {
    const req = new Request("https://web.example.com/api/auth/login", {
      headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.55" },
    });
    expect(clientIp(req)).toBe("203.0.113.55");

    for (let i = 0; i < 5120; i++) {
      rateLimit(`burst:${i}`, 10, 60_000);
    }
    expect(getRateLimitBucketCountForTest()).toBeLessThanOrEqual(5000);
  });
});

describe("Node BFF route handler", () => {
  const originalFetch = globalThis.fetch;
  const prevSecret = process.env.REVALIDATE_SECRET;

  beforeEach(() => {
    resetRateLimitBucketsForTest();
    process.env.REVALIDATE_SECRET = "test-secret";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (prevSecret === undefined) delete process.env.REVALIDATE_SECRET;
    else process.env.REVALIDATE_SECRET = prevSecret;
  });

  it("blocks AI training crawlers with 403", async () => {
    const ctx = createMockReqRes({ url: "/en", headers: { "user-agent": "GPTBot/1.0" } });
    const handled = await handleBffRequest(ctx.req, ctx.res, { isProd: true });
    expect(handled).toBe(true);
    expect(ctx.getStatus()).toBe(403);
  });

  it("isolates per-user token refresh so concurrent users never hijack sessions", async () => {
    let releaseRetryA!: () => void;
    const retryAGate = new Promise<void>((resolve) => {
      releaseRetryA = resolve;
    });
    const upstreamCalls: Array<{ url: string; headers: Record<string, string> }> = [];
    let refreshCalls = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      upstreamCalls.push({ url, headers: { ...headers } });

      if (url.endsWith("/web/refresh-token")) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            code: 0,
            data: { accessToken: "new-A", refreshToken: "ref-A-2", tokenName: "Authorization" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.endsWith("/web/user/profile") && headers.Authorization === "Bearer stale-A") {
        return new Response(JSON.stringify({ code: 401 }), { status: 401 });
      }
      if (url.endsWith("/web/user/profile") && headers.Authorization === "Bearer new-A") {
        await retryAGate;
        return new Response(JSON.stringify({ code: 0, data: { user: "A" } }), { status: 200 });
      }
      return new Response(JSON.stringify({ code: 0, data: [] }), { status: 200 });
    }) as typeof fetch;

    const ctxA = createMockReqRes({
      url: "/api/proxy/web/user/profile",
      headers: { cookie: "token=stale-A; refreshToken=ref-A-1", "x-forwarded-for": "10.0.0.1" },
    });
    const promiseA = handleBffRequest(ctxA.req, ctxA.res, { isProd: false });

    await vi.waitFor(() => {
      expect(refreshCalls).toBe(1);
      expect(upstreamCalls.some((c) => c.headers.Authorization === "Bearer new-A")).toBe(true);
    });

    const ctxB = createMockReqRes({
      url: "/api/proxy/web/articles",
      headers: { "x-forwarded-for": "10.0.0.2" },
    });
    await handleBffRequest(ctxB.req, ctxB.res, { isProd: false });
    expect(ctxB.getStatus()).toBe(200);
    expect(ctxB.getHeader("set-cookie")).toBeUndefined();

    releaseRetryA();
    await promiseA;
    expect(ctxA.getStatus()).toBe(200);
    const setCookieA = String(ctxA.getHeader("set-cookie") ?? "");
    expect(setCookieA).toContain("token=new-A");
    expect(setCookieA).toContain("refreshToken=ref-A-2");
  });

  it("enforces header-only auth on /api/revalidate and clears cookies on GET /api/auth/logout", async () => {
    const queryReval = createMockReqRes({
      method: "POST",
      url: "/api/revalidate?secret=test-secret",
    });
    await handleBffRequest(queryReval.req, queryReval.res, { isProd: false });
    expect(queryReval.getStatus()).toBe(401);

    const bearerReval = createMockReqRes({
      method: "POST",
      url: "/api/revalidate",
      headers: { authorization: "Bearer test-secret" },
    });
    await handleBffRequest(bearerReval.req, bearerReval.res, { isProd: false });
    expect(bearerReval.getStatus()).toBe(200);

    const badLogout = createMockReqRes({
      method: "GET",
      url: "/api/auth/logout?redirect=/%09/evil.example",
    });
    await handleBffRequest(badLogout.req, badLogout.res, { isProd: false });
    expect(badLogout.getStatus()).toBe(200);
    expect(badLogout.getHeader("location")).toBeUndefined();
  });
});

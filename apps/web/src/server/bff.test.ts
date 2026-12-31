import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeProxyPath } from "@/lib/http/proxy-path";
import {
  getRateLimitBucketCountForTest,
  rateLimit,
  resetRateLimitBucketsForTest,
} from "@/lib/http/rate-limit";
import { resolveSafeTokenHeaderName } from "@/lib/http/shared";
import {
  articleLookup,
  handleBffRequest,
  resetSitemapCacheForTest,
  resolveClientIp,
} from "@/server/bff";
import { buildCsp, isSameOriginMutation, safeRedirectTarget } from "@/server/security";
import { createMockReqRes } from "@/test/mock-http";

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
    expect(isSameOriginMutation({ host: "web.example.com", "sec-fetch-site": "same-site" })).toBe(
      false
    );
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

  it("enforces the hard rate-limit key ceiling", () => {
    for (let i = 0; i < 5120; i++) {
      rateLimit(`burst:${i}`, 10, 60_000);
    }
    expect(getRateLimitBucketCountForTest()).toBeLessThanOrEqual(5000);
  });
});

describe("client address resolution", () => {
  const previousHops = process.env.TRUSTED_PROXY_HOPS;

  afterEach(() => {
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  });

  it("ignores client-writable forwarding headers when no proxy is declared", () => {
    delete process.env.TRUSTED_PROXY_HOPS;
    const ctx = createMockReqRes({
      url: "/api/auth/login",
      headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.55", "x-real-ip": "10.8.0.1" },
      remoteAddress: "198.51.100.7",
    });
    expect(resolveClientIp(ctx.req)).toBe("198.51.100.7");
  });

  it("trusts the declared number of proxy hops from the right", () => {
    process.env.TRUSTED_PROXY_HOPS = "1";
    const ctx = createMockReqRes({
      url: "/api/auth/login",
      headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.55" },
      remoteAddress: "198.51.100.7",
    });
    expect(resolveClientIp(ctx.req)).toBe("203.0.113.55");

    process.env.TRUSTED_PROXY_HOPS = "2";
    expect(resolveClientIp(ctx.req)).toBe("1.2.3.4");
  });

  it("falls back to the socket address when a trusted hop is missing", () => {
    process.env.TRUSTED_PROXY_HOPS = "2";
    const ctx = createMockReqRes({
      url: "/api/auth/login",
      headers: { "x-forwarded-for": "203.0.113.55" },
      remoteAddress: "198.51.100.7",
    });
    expect(resolveClientIp(ctx.req)).toBe("198.51.100.7");
  });
});

describe("Node BFF route handler", () => {
  const originalFetch = globalThis.fetch;
  const previousSiteUrl = process.env.SITE_URL;
  const previousHops = process.env.TRUSTED_PROXY_HOPS;

  beforeEach(() => {
    resetRateLimitBucketsForTest();
    resetSitemapCacheForTest();
    delete process.env.TRUSTED_PROXY_HOPS;
    delete process.env.SITE_URL;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    if (previousSiteUrl === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = previousSiteUrl;
    if (previousHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = previousHops;
  });

  it("blocks AI training crawlers with 403", async () => {
    const ctx = createMockReqRes({ url: "/en", headers: { "user-agent": "GPTBot/1.0" } });
    const handled = await handleBffRequest(ctx.req, ctx.res, { isProd: true });
    expect(handled).toBe(true);
    expect(ctx.getStatus()).toBe(403);
  });

  it("has no revalidate endpoint", async () => {
    const ctx = createMockReqRes({
      method: "POST",
      url: "/api/revalidate",
      headers: { authorization: "Bearer whatever" },
    });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(404);
  });

  it("clears cookies on GET /api/auth/logout and rejects unsafe redirect targets", async () => {
    const badLogout = createMockReqRes({
      method: "GET",
      url: "/api/auth/logout?redirect=/%09/evil.example",
    });
    await handleBffRequest(badLogout.req, badLogout.res, { isProd: false });
    expect(badLogout.getStatus()).toBe(200);
    expect(badLogout.getHeader("location")).toBeUndefined();
    expect(String(badLogout.getHeader("set-cookie"))).toContain("token=");
  });

  it("isolates per-user token refresh so concurrent users never hijack sessions", async () => {
    let releaseRetryA!: () => void;
    const retryAGate = new Promise<void>((resolve) => {
      releaseRetryA = resolve;
    });
    const upstreamCalls: Array<{ url: string; headers: Record<string, string> }> = [];
    let refreshCalls = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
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

  it("limits logins per client even when every request claims a different forwarded address", async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 401, message: "bad credentials" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      const ctx = createMockReqRes({
        method: "POST",
        url: "/api/auth/login",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `10.9.0.${i}`,
          "x-real-ip": `10.8.0.${i}`,
        },
        remoteAddress: "203.0.113.9",
        body: JSON.stringify({ username: "alice", password: "wrong" }),
      });
      await handleBffRequest(ctx.req, ctx.res, { isProd: false });
      statuses.push(ctx.getStatus());
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(401));
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it("tells the backend which client it is calling for", async () => {
    let forwardedFor: string | undefined;
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      forwardedFor = headers["X-Forwarded-For"];
      return new Response(JSON.stringify({ code: 0, data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const ctx = createMockReqRes({
      url: "/api/proxy/web/articles",
      remoteAddress: "203.0.113.9",
      headers: { "x-forwarded-for": "1.2.3.4" },
    });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(200);
    expect(forwardedFor).toBe("203.0.113.9");
  });

  it("answers 504 on a backend timeout and 502 on other failures", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});

    globalThis.fetch = vi.fn(async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }) as typeof fetch;
    const timeout = createMockReqRes({ url: "/api/proxy/web/articles?token=secret" });
    await handleBffRequest(timeout.req, timeout.res, { isProd: false });
    expect(timeout.getStatus()).toBe(504);

    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const failure = createMockReqRes({ url: "/api/proxy/web/articles?token=secret" });
    await handleBffRequest(failure.req, failure.res, { isProd: false });
    expect(failure.getStatus()).toBe(502);

    const logged = errorLog.mock.calls.map((call) => call.join(" ")).join("\n");
    expect(logged).toContain("upstream GET /web/articles failed");
    expect(logged).not.toContain("secret");
  });

  it("rejects an oversized login body before parsing it", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const ctx = createMockReqRes({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      body: "x".repeat(65 * 1024),
    });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("builds sitemap, robots and rss links from SITE_URL when it is set", async () => {
    process.env.SITE_URL = "https://www.example.com";
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 0,
          data: { list: [{ slug: "hello", title: "Hello", summary: "Hi" }] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const robots = createMockReqRes({
      url: "/robots.txt",
      headers: { host: "evil.example" },
    });
    await handleBffRequest(robots.req, robots.res, { isProd: false });
    expect(robots.getText()).toContain("Sitemap: https://www.example.com/sitemap.xml");

    const sitemap = createMockReqRes({ url: "/sitemap.xml", headers: { host: "evil.example" } });
    await handleBffRequest(sitemap.req, sitemap.res, { isProd: false });
    expect(sitemap.getText()).toContain("<loc>https://www.example.com/en</loc>");
    expect(sitemap.getText()).not.toContain("evil.example");

    const rss = createMockReqRes({ url: "/rss.xml", headers: { host: "evil.example" } });
    await handleBffRequest(rss.req, rss.res, { isProd: false });
    expect(rss.getText()).toContain("https://www.example.com/en/articles/hello");
    expect(rss.getText()).not.toContain("evil.example");
  });
});

describe("BFF auth and proxy success paths", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitBucketsForTest();
    delete process.env.TRUSTED_PROXY_HOPS;
    delete process.env.SITE_URL;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("exchanges a successful login for HttpOnly cookies", async () => {
    let forwarded: string | undefined;
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      forwarded = ((init?.headers ?? {}) as Record<string, string>)["X-Forwarded-For"];
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            accessToken: "access-1",
            tokenName: "Authorization",
            refreshToken: "refresh-1",
            userId: 7,
            username: "alice",
            nickname: "Alice",
            avatar: "",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const ctx = createMockReqRes({
      method: "POST",
      url: "/api/auth/login",
      headers: { "content-type": "application/json" },
      remoteAddress: "203.0.113.20",
      body: JSON.stringify({ username: "alice", password: "secret" }),
    });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(200);
    expect(ctx.getJson()).toMatchObject({ code: 0, data: { userId: 7, username: "alice" } });
    const cookies = String(ctx.getHeader("set-cookie"));
    expect(cookies).toContain("token=access-1");
    expect(cookies).toContain("HttpOnly");
    expect(cookies).toContain("refreshToken=refresh-1");
    expect(forwarded).toBe("203.0.113.20");
  });

  it("exchanges a successful registration for HttpOnly cookies", async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            accessToken: "access-2",
            tokenName: "satoken",
            refreshToken: "refresh-2",
            userId: 8,
            username: "bob",
            nickname: "Bob",
            avatar: "",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const ctx = createMockReqRes({
      method: "POST",
      url: "/api/auth/register",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "bob@example.com", password: "Password1", code: "123456" }),
    });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(200);
    expect(String(ctx.getHeader("set-cookie"))).toContain("token=access-2");
  });

  it("forwards logout revocation and clears cookies", async () => {
    let upstreamUrl = "";
    let upstreamAuth = "";
    let upstreamBody = "";
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      upstreamUrl = String(input);
      upstreamAuth = ((init?.headers ?? {}) as Record<string, string>).Authorization ?? "";
      upstreamBody = String(init?.body ?? "");
      return new Response(JSON.stringify({ code: 0 }), { status: 200 });
    }) as typeof fetch;

    const ctx = createMockReqRes({
      method: "POST",
      url: "/api/auth/logout",
      headers: { cookie: "token=tok; refreshToken=ref; tokenName=Authorization" },
    });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(200);
    expect(upstreamUrl).toContain("/web/logout");
    expect(upstreamAuth).toBe("Bearer tok");
    expect(upstreamBody).toContain("ref");
    expect(String(ctx.getHeader("set-cookie"))).toContain("Max-Age=0");
  });

  it("rotates cookies on GET /api/auth/refresh and redirects to the target", async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            accessToken: "new-token",
            refreshToken: "new-refresh",
            tokenName: "Authorization",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const success = createMockReqRes({
      url: "/api/auth/refresh?redirect=%2Fen%2Fprofile",
      headers: { cookie: "refreshToken=old-refresh" },
    });
    await handleBffRequest(success.req, success.res, { isProd: false });
    expect(success.getStatus()).toBe(307);
    expect(success.getHeader("location")).toBe("http://localhost:3000/en/profile");
    expect(String(success.getHeader("set-cookie"))).toContain("token=new-token");

    const missing = createMockReqRes({ url: "/api/auth/refresh" });
    await handleBffRequest(missing.req, missing.res, { isProd: false });
    expect(missing.getStatus()).toBe(307);
    expect(String(missing.getHeader("set-cookie"))).toContain("Max-Age=0");
  });

  it("proxies a JSON mutation with its body and visitor address", async () => {
    let receivedBody = "";
    let receivedType = "";
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      receivedBody = Buffer.from(init?.body as Buffer).toString("utf8");
      receivedType = ((init?.headers ?? {}) as Record<string, string>)["Content-Type"] ?? "";
      return new Response(JSON.stringify({ code: 0, data: 99 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const ctx = createMockReqRes({
      method: "POST",
      url: "/api/proxy/web/articles",
      headers: {
        "content-type": "application/json",
        cookie: "token=tok",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({ title: "Hello" }),
    });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(200);
    expect(ctx.getJson()).toEqual({ code: 0, data: 99 });
    expect(receivedBody).toBe('{"title":"Hello"}');
    expect(receivedType).toBe("application/json");
  });

  it("forwards a well-formed idempotency token to the backend and no other client header", async () => {
    const seen: Record<string, string>[] = [];
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      seen.push((init?.headers ?? {}) as Record<string, string>);
      return new Response(JSON.stringify({ code: 0, data: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const send = async (token: string) => {
      const ctx = createMockReqRes({
        method: "POST",
        url: "/api/proxy/web/articles",
        headers: {
          "content-type": "application/json",
          cookie: "token=tok",
          origin: "http://localhost:3000",
          "x-idempotent-token": token,
          "x-evil": "1",
        },
        body: JSON.stringify({ title: "t" }),
      });
      await handleBffRequest(ctx.req, ctx.res, { isProd: false });
      expect(ctx.getStatus()).toBe(200);
    };

    await send("3f2b8c1e-9a4d-4e6f-8b7a-0c1d2e3f4a5b");
    await send("not-a-uuid");

    expect(seen[0]?.["X-Idempotent-Token"]).toBe("3f2b8c1e-9a4d-4e6f-8b7a-0c1d2e3f4a5b");
    expect(seen[0]?.["x-evil"]).toBeUndefined();
    expect(seen[1]?.["X-Idempotent-Token"]).toBeUndefined();
  });

  it("keeps the rss feed usable when the backend is unreachable", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const ctx = createMockReqRes({ url: "/rss.xml" });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(200);
    expect(ctx.getText()).toContain('<rss version="2.0">');
  });
});

describe("article head lookup and sitemap caching", () => {
  const originalFetch = globalThis.fetch;
  const previousSiteUrl = process.env.SITE_URL;

  beforeEach(() => {
    resetRateLimitBucketsForTest();
    resetSitemapCacheForTest();
    delete process.env.TRUSTED_PROXY_HOPS;
    delete process.env.SITE_URL;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    if (previousSiteUrl === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = previousSiteUrl;
  });

  it("maps article fields and caches both found and missing articles", async () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls += 1;
      const url = String(input);
      if (url.endsWith("/web/articles/hello")) {
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              title: "Hello",
              summary: "Summary",
              slug: "hello",
              publishTime: "2026-12-01T10:00:00",
              coverImageUrl: "https://cdn.example/cover.png",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ code: 404 }), { status: 404 });
    }) as typeof fetch;

    const ctx = createMockReqRes({ url: "/en/articles/hello", remoteAddress: "203.0.113.30" });
    const lookup = articleLookup(ctx.req);
    const first = await lookup("hello");
    expect(first).toMatchObject({
      title: "Hello",
      summary: "Summary",
      slug: "hello",
      publishTime: "2026-12-01T10:00:00",
      coverImageUrl: "https://cdn.example/cover.png",
    });
    const second = await lookup("hello");
    expect(second).toEqual(first);
    expect(calls).toBe(1);

    const missing = await lookup("missing-slug");
    expect(missing).toBeNull();
    const missingAgain = await lookup("missing-slug");
    expect(missingAgain).toBeNull();
    expect(calls).toBe(2);
  });

  it("handles backend failures and unusual envelopes without caching them", async () => {
    const ctx = createMockReqRes({ url: "/en/articles/x", remoteAddress: "203.0.113.31" });
    const lookup = articleLookup(ctx.req);

    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect(await lookup("unreachable")).toBeUndefined();

    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 0 }), { status: 500 });
    }) as typeof fetch;
    expect(await lookup("error-500")).toBeUndefined();

    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 500, message: "boom" }), { status: 200 });
    }) as typeof fetch;
    expect(await lookup("error-code")).toBeUndefined();

    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 404 }), { status: 200 });
    }) as typeof fetch;
    expect(await lookup("code-404")).toBeNull();

    globalThis.fetch = vi.fn(async () => {
      return new Response(JSON.stringify({ code: 0, data: null }), { status: 200 });
    }) as typeof fetch;
    expect(await lookup("data-null")).toBeNull();

    globalThis.fetch = vi.fn(async () => {
      return new Response("not json", { status: 200 });
    }) as typeof fetch;
    expect(await lookup("bad-json")).toBeUndefined();
  });

  it("caps uncached article lookups per client per minute", async () => {
    const ctx = createMockReqRes({ url: "/en/articles/rl", remoteAddress: "203.0.113.32" });
    const lookup = articleLookup(ctx.req);
    const fetchMock = vi.fn(async () => new Response("nope", { status: 500 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    for (let i = 0; i < 70; i += 1) {
      await lookup(`rate-limited-${i}`);
    }
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(60);
  });

  it("builds and caches the sitemap, falling back to static links on failure", async () => {
    process.env.SITE_URL = "https://sitemap.example";
    const firstPage = Array.from({ length: 100 }, (_, i) => ({ slug: `post-${i}` }));
    let calls = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      calls += 1;
      const url = new URL(String(input));
      const page = Number(url.searchParams.get("currentPage"));
      return new Response(
        JSON.stringify({
          code: 0,
          data: { list: page === 1 ? firstPage : [{ slug: "post-100" }] },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const ctx = createMockReqRes({ url: "/sitemap.xml", remoteAddress: "203.0.113.33" });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    expect(ctx.getStatus()).toBe(200);
    const xml = ctx.getText();
    expect(xml).toContain("<loc>https://sitemap.example/en/articles/post-0</loc>");
    expect(xml).toContain("<loc>https://sitemap.example/zh/articles/post-100</loc>");
    expect(calls).toBe(2);

    const cached = createMockReqRes({ url: "/sitemap.xml" });
    await handleBffRequest(cached.req, cached.res, { isProd: false });
    expect(cached.getText()).toBe(xml);
    expect(calls).toBe(2);

    process.env.SITE_URL = "https://sitemap-other.example";
    const otherSite = createMockReqRes({ url: "/sitemap.xml" });
    await handleBffRequest(otherSite.req, otherSite.res, { isProd: false });
    expect(otherSite.getText()).toContain(
      "<loc>https://sitemap-other.example/en/articles/post-0</loc>"
    );
    expect(calls).toBe(2);

    resetSitemapCacheForTest();
    process.env.SITE_URL = "https://sitemap-fail.example";
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("down");
    }) as typeof fetch;
    const fallback = createMockReqRes({ url: "/sitemap.xml" });
    await handleBffRequest(fallback.req, fallback.res, { isProd: false });
    expect(fallback.getStatus()).toBe(200);
    expect(fallback.getText()).toContain("<loc>https://sitemap-fail.example/en</loc>");
    expect(fallback.getText()).not.toContain("/articles/post-0");
  });

  it("caches the sitemap article list across Host headers when SITE_URL is unset", async () => {
    let calls = 0;
    globalThis.fetch = vi.fn(async () => {
      calls += 1;
      return new Response(JSON.stringify({ code: 0, data: { list: [{ slug: "shared-post" }] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    for (const host of ["one.example", "two.example", "three.example"]) {
      const ctx = createMockReqRes({ url: "/sitemap.xml", headers: { host } });
      await handleBffRequest(ctx.req, ctx.res, { isProd: false });
      expect(ctx.getText()).toContain(`<loc>http://${host}/en/articles/shared-post</loc>`);
    }
    expect(calls).toBe(1);
  });
});

describe("BFF password lifecycle", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetRateLimitBucketsForTest();
    delete process.env.TRUSTED_PROXY_HOPS;
    delete process.env.SITE_URL;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  function envelopeResponse(data: Record<string, unknown>, status = 200): Response {
    return new Response(JSON.stringify(status === 200 ? { code: 0, data } : data), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  function stubUpstreamJson(payload: Record<string, unknown>, status = 200): void {
    globalThis.fetch = vi.fn(async () => envelopeResponse(payload, status)) as typeof fetch;
  }

  async function postAuth(path: string, body: unknown, remoteAddress: string) {
    const ctx = createMockReqRes({
      method: "POST",
      url: path,
      headers: { "content-type": "application/json" },
      remoteAddress,
      body: JSON.stringify(body),
    });
    await handleBffRequest(ctx.req, ctx.res, { isProd: false });
    return ctx;
  }

  it("persists passwordChangeRequired in login JSON without exposing tokens", async () => {
    stubUpstreamJson({
      accessToken: "restricted-access",
      tokenName: "Authorization",
      refreshToken: "restricted-refresh",
      userId: 11,
      username: "erin",
      nickname: "Erin",
      avatar: "",
      passwordChangeRequired: true,
    });
    const ctx = await postAuth(
      "/api/auth/login",
      { username: "erin", password: "OldPassw0rd" },
      "203.0.113.91"
    );
    expect(ctx.getStatus()).toBe(200);
    expect(ctx.getJson()).toEqual({
      code: 0,
      message: "ok",
      data: {
        userId: 11,
        username: "erin",
        nickname: "Erin",
        avatar: "",
        passwordChangeRequired: true,
      },
    });
    expect(ctx.getText()).not.toContain("restricted-access");
    const cookies = ctx.getHeader("set-cookie");
    expect(Array.isArray(cookies) ? cookies.join(";") : String(cookies)).toContain("hasSession=1");
  });

  it("returns passwordChangeRequired=false in register response when omitted by backend", async () => {
    stubUpstreamJson({
      accessToken: "reg-access",
      refreshToken: "reg-refresh",
      userId: 12,
      username: "frank",
      nickname: "F",
      avatar: "",
    });
    const ctx = await postAuth(
      "/api/auth/register",
      { email: "f@example.com", password: "Password1", code: "123456" },
      "203.0.113.92"
    );
    expect(ctx.getStatus()).toBe(200);
    expect(ctx.getJson()).toMatchObject({
      code: 0,
      data: { userId: 12, passwordChangeRequired: false },
    });
  });

  it("uses realm-specific fallback messages when upstream auth responses omit a message", async () => {
    stubUpstreamJson({ code: 999 }, 400);
    const registerFailed = await postAuth(
      "/api/auth/register",
      { email: "x@example.com", password: "Password1", code: "1234" },
      "203.0.113.93"
    );
    expect(registerFailed.getStatus()).toBe(400);
    expect(registerFailed.getJson()).toMatchObject({ code: 999, message: "Registration failed" });

    stubUpstreamJson({}, 200);
    const loginFailed = await postAuth(
      "/api/auth/login",
      { username: "x", password: "Password1" },
      "203.0.113.94"
    );
    expect(loginFailed.getStatus()).toBe(401);
    expect(loginFailed.getJson()).toMatchObject({ message: "Login failed" });
  });

  it("clears all auth cookies on confirmed change-password success and not on failure", async () => {
    let changeSucceeds = true;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/web/user/change-password")) {
        return new Response(
          JSON.stringify(
            changeSucceeds
              ? { code: 0, message: "ok", data: true }
              : { code: 10, message: "New password must differ" }
          ),
          {
            status: changeSucceeds ? 200 : 400,
            headers: { "Content-Type": "application/json" },
          }
        );
      }
      return new Response(JSON.stringify({ code: 0, data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const sendChange = async () => {
      const ctx = createMockReqRes({
        method: "POST",
        url: "/api/proxy/web/user/change-password",
        headers: {
          "content-type": "application/json",
          cookie: "token=tok; refreshToken=ref; tokenName=Authorization",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          oldPassword: "OldPassw0rd",
          newPassword: "NewPassw0rd",
          confirmPassword: "NewPassw0rd",
        }),
      });
      await handleBffRequest(ctx.req, ctx.res, { isProd: false });
      return ctx;
    };

    const ok = await sendChange();
    expect(ok.getStatus()).toBe(200);
    const rawCookies = ok.getHeader("set-cookie");
    const cookieHeaders = Array.isArray(rawCookies) ? rawCookies : [String(rawCookies)];
    expect(cookieHeaders).toHaveLength(4);
    const joined = cookieHeaders.join("\n");
    for (const name of ["token=", "tokenName=", "refreshToken=", "hasSession="]) {
      expect(joined).toContain(`${name};`);
    }
    for (const cookie of cookieHeaders) {
      expect(cookie).toContain("Max-Age=0");
      if (!cookie.startsWith("hasSession=")) {
        expect(cookie).toContain("HttpOnly");
      }
    }

    changeSucceeds = false;
    const failed = await sendChange();
    expect(failed.getStatus()).toBe(400);
    expect(failed.getHeader("set-cookie")).toBeUndefined();
  });

  it("does not re-mint cookies when revoked tokens fail refresh after password change", async () => {
    const seenUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      seenUrls.push(url);
      if (url.endsWith("/web/refresh-token")) {
        return new Response(JSON.stringify({ code: 401, message: "refresh token invalid" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ code: 401, message: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const proxy = createMockReqRes({
      url: "/api/proxy/web/user/profile",
      headers: { cookie: "token=revoked-access; refreshToken=revoked-refresh" },
    });
    await handleBffRequest(proxy.req, proxy.res, { isProd: false });
    expect(proxy.getStatus()).toBe(401);
    expect(proxy.getHeader("set-cookie")).toBeUndefined();
    expect(seenUrls.some((url) => url.endsWith("/web/refresh-token"))).toBe(true);

    const refreshRoute = createMockReqRes({
      url: "/api/auth/refresh",
      headers: { cookie: "refreshToken=revoked-refresh" },
    });
    await handleBffRequest(refreshRoute.req, refreshRoute.res, { isProd: false });
    expect(refreshRoute.getStatus()).toBe(307);
    expect(String(refreshRoute.getHeader("location"))).toContain("/en/login");
    expect(String(refreshRoute.getHeader("set-cookie"))).toContain("Max-Age=0");
  });
});

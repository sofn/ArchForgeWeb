import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { normalizeProxyPath } from "@/lib/http/proxy-path";
import { resolveSafeTokenHeaderName } from "@/lib/http/shared";

function makeRequest(path: string, cookies: Record<string, string> = {}, ip = "127.0.0.1"): NextRequest {
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  const headers: Record<string, string> = { "x-forwarded-for": ip };
  if (cookieHeader) headers.cookie = cookieHeader;
  return new NextRequest(`http://localhost:3000${path}`, { method: "GET", headers });
}

describe("normalizeProxyPath (H13)", () => {
  it("allows normalized web/* paths", () => {
    const res = normalizeProxyPath("/api/proxy/web/articles/hello-world");
    expect(res).toEqual({
      ok: true,
      normalizedPath: "web/articles/hello-world",
      encodedPath: "web/articles/hello-world",
    });
  });

  it("blocks non-web upstream routes such as actuator or openapi docs", () => {
    expect(normalizeProxyPath("/api/proxy/actuator/health")).toEqual({ ok: false, status: 404 });
    expect(normalizeProxyPath("/api/proxy/v3/api-docs")).toEqual({ ok: false, status: 404 });
    expect(normalizeProxyPath("/api/proxy/admin/user")).toEqual({ ok: false, status: 404 });
  });

  it("blocks auth endpoints including trailing slash, double slash, dot segments, and encoded slashes", () => {
    expect(normalizeProxyPath("/api/proxy/web/login")).toEqual({ ok: false, status: 404 });
    expect(normalizeProxyPath("/api/proxy/web/LOGIN")).toEqual({ ok: false, status: 404 });
    expect(normalizeProxyPath("/api/proxy/web/login/")).toEqual({ ok: false, status: 400 });
    expect(normalizeProxyPath("/api/proxy/web//login")).toEqual({ ok: false, status: 400 });
    expect(normalizeProxyPath("/api/proxy/web/./login")).toEqual({ ok: false, status: 400 });
    expect(normalizeProxyPath("/api/proxy/web/articles/../login")).toEqual({ ok: false, status: 400 });
    expect(normalizeProxyPath("/api/proxy/web/login%2f")).toEqual({ ok: false, status: 400 });
    expect(normalizeProxyPath("/api/proxy/web/%2e%2e/actuator")).toEqual({ ok: false, status: 400 });
  });

  it("returns 400 instead of throwing URIError on malformed percent-encoding", () => {
    expect(normalizeProxyPath("/api/proxy/web/%E0%A4%A")).toEqual({ ok: false, status: 400 });
  });
});

describe("resolveSafeTokenHeaderName (H14)", () => {
  it("accepts only allowlisted sa-token header names", () => {
    expect(resolveSafeTokenHeaderName("Authorization")).toBe("Authorization");
    expect(resolveSafeTokenHeaderName("authorization")).toBe("Authorization");
    expect(resolveSafeTokenHeaderName("satoken")).toBe("satoken");
    expect(resolveSafeTokenHeaderName("X-Forwarded-For")).toBe("Authorization");
    expect(resolveSafeTokenHeaderName("Host")).toBe("Authorization");
    expect(resolveSafeTokenHeaderName("Bad\r\nHeader")).toBe("Authorization");
    expect(resolveSafeTokenHeaderName(undefined)).toBe("Authorization");
  });
});

describe("/api/proxy/[...path] route security (C1, H13, H14)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("isolates token rotation per user so concurrent users never hijack sessions (C1)", async () => {
    let releaseRetryA!: () => void;
    const retryAGate = new Promise<void>((resolve) => {
      releaseRetryA = resolve;
    });

    const upstreamCalls: Array<{ url: string; headers: Record<string, string>; redirect?: RequestRedirect }> = [];
    let refreshCalls = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      upstreamCalls.push({ url, headers: { ...headers }, redirect: init?.redirect });

      if (url.endsWith("/web/refresh-token")) {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            code: 0,
            data: {
              accessToken: "access-A-new",
              refreshToken: "refresh-A-new",
              tokenName: "Authorization",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/web/user/profile") && headers.Authorization === "Bearer access-A-expired") {
        return new Response(JSON.stringify({ code: 401 }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.endsWith("/web/user/profile") && headers.Authorization === "Bearer access-A-new") {
        await retryAGate;
        return new Response(JSON.stringify({ code: 0, data: { user: "A" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.endsWith("/web/articles")) {
        return new Response(JSON.stringify({ code: 0, data: { list: [] } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response("unexpected", { status: 500 });
    }) as typeof fetch;

    const reqA = makeRequest(
      "/api/proxy/web/user/profile",
      { token: "access-A-expired", refreshToken: "refresh-A-old", tokenName: "Authorization" },
      "10.0.0.1"
    );
    const promiseA = GET(reqA);

    // Wait until User A has finished refresh and entered the gated retry fetch
    await vi.waitFor(() => {
      expect(refreshCalls).toBe(1);
      expect(
        upstreamCalls.some((c) => c.url.endsWith("/web/user/profile") && c.headers.Authorization === "Bearer access-A-new")
      ).toBe(true);
    });

    // User B (unauthenticated) makes a concurrent request while User A's retry is still in flight
    const reqB = makeRequest("/api/proxy/web/articles", {}, "10.0.0.2");
    const resB = await GET(reqB);
    expect(resB.status).toBe(200);
    expect(resB.headers.get("set-cookie")).toBeNull();

    const callB = upstreamCalls.find((c) => c.url.endsWith("/web/articles"));
    expect(callB?.headers.Authorization).toBeUndefined();
    expect(callB?.redirect).toBe("manual");

    // Now let User A finish and verify User A gets their rotated cookies
    releaseRetryA();
    const resA = await promiseA;
    expect(resA.status).toBe(200);
    const setCookieA = resA.headers.get("set-cookie") ?? "";
    expect(setCookieA).toContain("token=access-A-new");
    expect(setCookieA).toContain("refreshToken=refresh-A-new");
  });

  it("coalesces concurrent 401 refreshes for the same refreshToken into one backend call (C1)", async () => {
    let refreshCount = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (url.endsWith("/web/refresh-token")) {
        refreshCount += 1;
        await new Promise((r) => setTimeout(r, 10));
        return new Response(
          JSON.stringify({
            code: 0,
            data: { accessToken: "fresh-token", refreshToken: "fresh-refresh", tokenName: "Authorization" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (headers.Authorization === "Bearer stale-token") {
        return new Response(JSON.stringify({ code: 401 }), { status: 401 });
      }
      return new Response(JSON.stringify({ code: 0, data: true }), { status: 200 });
    }) as typeof fetch;

    const [res1, res2] = await Promise.all([
      GET(makeRequest("/api/proxy/web/user/profile", { token: "stale-token", refreshToken: "same-refresh" }, "10.0.0.3")),
      GET(makeRequest("/api/proxy/web/user/articles", { token: "stale-token", refreshToken: "same-refresh" }, "10.0.0.3")),
    ]);

    expect(refreshCount).toBe(1);
    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);
    expect(res1.headers.get("set-cookie")).toContain("token=fresh-token");
    expect(res2.headers.get("set-cookie")).toContain("token=fresh-token");
  });

  it("rejects tampered tokenName cookies and falls back to Authorization (H14)", async () => {
    let forwardedHeaders: Record<string, string> = {};
    globalThis.fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      forwardedHeaders = { ...((init?.headers ?? {}) as Record<string, string>) };
      return new Response(JSON.stringify({ code: 0, data: [] }), { status: 200 });
    }) as typeof fetch;

    const req = makeRequest(
      "/api/proxy/web/articles",
      { token: "my-token", tokenName: "X-Forwarded-For" },
      "10.0.0.4"
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(forwardedHeaders["X-Forwarded-For"]).toBeUndefined();
    expect(forwardedHeaders.Authorization).toBe("Bearer my-token");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { isSameOriginMutation, safeRedirectTarget } from "@/lib/http/origin-check";
import {
  clientIp,
  getRateLimitBucketCountForTest,
  rateLimit,
  resetRateLimitBucketsForTest,
} from "@/lib/http/rate-limit";
import { GET as logoutGet, POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as refreshGet } from "@/app/api/auth/refresh/route";
import { POST as revalidatePost } from "@/app/api/revalidate/route";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
}));

describe("safeRedirectTarget & isSameOriginMutation (M12, M13)", () => {
  const origin = "https://web.example.com";

  it("rejects control characters (tab/CR/LF) that WHATWG URL strips to prevent open redirect (M12)", () => {
    expect(safeRedirectTarget("/zh/login?next=1", origin)).toBe("/zh/login?next=1");
    expect(safeRedirectTarget("/\t/evil.example", origin)).toBeNull();
    expect(safeRedirectTarget("/\r\n/evil.example", origin)).toBeNull();
    expect(safeRedirectTarget("//evil.example", origin)).toBeNull();
    expect(safeRedirectTarget("/\\evil.example", origin)).toBeNull();
    expect(safeRedirectTarget("https://evil.example/a", origin)).toBeNull();
  });

  it("blocks cross-site and sibling same-site mutations (M13)", () => {
    const crossOrigin = new NextRequest("https://web.example.com/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://evil.example.com" },
    });
    expect(isSameOriginMutation(crossOrigin)).toBe(false);

    const sameSiteSibling = new NextRequest("https://web.example.com/api/auth/logout", {
      method: "POST",
      headers: { "sec-fetch-site": "same-site" },
    });
    expect(isSameOriginMutation(sameSiteSibling)).toBe(false);

    const validSameOrigin = new NextRequest("https://web.example.com/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://web.example.com", "sec-fetch-site": "same-origin" },
    });
    expect(isSameOriginMutation(validSameOrigin)).toBe(true);

    const proxiedSameOrigin = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        host: "127.0.0.1:3000",
        origin: "http://127.0.0.1:3000",
        "sec-fetch-site": "same-origin",
      },
    });
    expect(isSameOriginMutation(proxiedSameOrigin)).toBe(true);
  });

  it("GET /api/auth/logout clears local cookies without revoking backend session (M13)", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const req = new NextRequest("https://web.example.com/api/auth/logout?redirect=/%09/evil.example", {
      method: "GET",
      headers: { cookie: "token=t1; refreshToken=r1" },
    });
    const res = await logoutGet(req);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.status).toBe(200); // invalid redirect target rejected, returns JSON instead of external redirect
    expect(res.headers.get("set-cookie")).toContain("token=;");
    fetchSpy.mockRestore();
  });

  it("POST /api/auth/logout rejects cross-origin calls with 403 (M13)", async () => {
    const req = new NextRequest("https://web.example.com/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    });
    const res = await logoutPost(req);
    expect(res.status).toBe(403);
  });
});

describe("rate-limit IP extraction & hard memory cap (M14)", () => {
  const prevHops = process.env.TRUSTED_PROXY_HOPS;

  beforeEach(() => {
    resetRateLimitBucketsForTest();
    delete process.env.TRUSTED_PROXY_HOPS;
  });

  afterEach(() => {
    if (prevHops === undefined) delete process.env.TRUSTED_PROXY_HOPS;
    else process.env.TRUSTED_PROXY_HOPS = prevHops;
  });

  it("uses rightmost proxy-appended IP instead of spoofable leftmost X-Forwarded-For", () => {
    const req = new Request("https://web.example.com/api/auth/login", {
      headers: { "x-forwarded-for": "1.2.3.4, 203.0.113.55" },
    });
    expect(clientIp(req)).toBe("203.0.113.55");

    process.env.TRUSTED_PROXY_HOPS = "2";
    const req2 = new Request("https://web.example.com/api/auth/login", {
      headers: { "x-forwarded-for": "6.6.6.6, 198.51.100.7, 10.0.0.1" },
    });
    expect(clientIp(req2)).toBe("198.51.100.7");
  });

  it("enforces hard MAX_TRACKED_KEYS ceiling inside a single window", () => {
    for (let i = 0; i < 5150; i++) {
      rateLimit(`burst:${i}`, 10, 60_000);
    }
    expect(getRateLimitBucketCountForTest()).toBeLessThanOrEqual(5000);
  });
});

describe("GET /api/auth/refresh SSR trampoline (M15)", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("rotates cookies and redirects back to target when refresh succeeds", async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          code: 0,
          data: { accessToken: "rotated-at", refreshToken: "rotated-rt", tokenName: "Authorization" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    ) as typeof fetch;

    const req = new NextRequest(
      "https://web.example.com/api/auth/refresh?redirect=/zh/profile&login=/zh/login",
      { method: "GET", headers: { cookie: "refreshToken=rt-1" } }
    );
    const res = await refreshGet(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://web.example.com/zh/profile");
    expect(res.headers.get("set-cookie")).toContain("token=rotated-at");
  });

  it("clears cookies and redirects to login when refresh fails", async () => {
    globalThis.fetch = vi.fn(async () => new Response("unauthorized", { status: 401 })) as typeof fetch;

    const req = new NextRequest(
      "https://web.example.com/api/auth/refresh?redirect=/zh/profile&login=/zh/login",
      { method: "GET", headers: { cookie: "refreshToken=rt-dead" } }
    );
    const res = await refreshGet(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://web.example.com/zh/login");
    expect(res.headers.get("set-cookie")).toContain("token=;");
  });
});

describe("POST /api/revalidate header auth & constant-time compare (L6)", () => {
  const prevSecret = process.env.REVALIDATE_SECRET;

  beforeEach(() => {
    process.env.REVALIDATE_SECRET = "super-secret-token";
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.REVALIDATE_SECRET;
    else process.env.REVALIDATE_SECRET = prevSecret;
  });

  it("rejects query-string secrets and accepts Authorization Bearer / X-Revalidate-Secret", async () => {
    const queryReq = new NextRequest("https://web.example.com/api/revalidate?secret=super-secret-token", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tags: ["articles"] }),
    });
    expect((await revalidatePost(queryReq)).status).toBe(401);

    const bearerReq = new NextRequest("https://web.example.com/api/revalidate", {
      method: "POST",
      headers: {
        authorization: "Bearer super-secret-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ tags: ["articles"] }),
    });
    expect((await revalidatePost(bearerReq)).status).toBe(200);

    const headerReq = new NextRequest("https://web.example.com/api/revalidate", {
      method: "POST",
      headers: {
        "x-revalidate-secret": "super-secret-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ tags: ["categories"] }),
    });
    expect((await revalidatePost(headerReq)).status).toBe(200);
  });
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMockReqRes } from "@/test/mock-http";
import { createApp } from "@/server/app";

const INDEX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <!--head:start-->
    <title>ArchForgeWeb</title>
    <!--head:end-->
    <script nonce="__CSP_NONCE__">window.__theme = true;</script>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/assets/app.js"></script>
  </body>
</html>
`;

const LARGE_JS = `export const data = "${"abcdefghij".repeat(300)}";\n`;

let distDir: string;
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  distDir = mkdtempSync(path.join(tmpdir(), "archforge-web-app-"));
  mkdirSync(path.join(distDir, "assets"), { recursive: true });
  mkdirSync(path.join(distDir, "icons"), { recursive: true });
  writeFileSync(path.join(distDir, "index.html"), INDEX_HTML);
  writeFileSync(path.join(distDir, "assets", "app.js"), LARGE_JS);
  writeFileSync(path.join(distDir, "icons", "icon.png"), Buffer.from([137, 80, 78, 71]));
  app = createApp({ distDir, isProd: true });
});

afterAll(() => {
  rmSync(distDir, { recursive: true, force: true });
});

describe("production request handler", () => {
  it("answers /healthz without a session or CSP", async () => {
    const ctx = createMockReqRes({ url: "/healthz" });
    await app(ctx.req, ctx.res);
    expect(ctx.getStatus()).toBe(200);
    expect(ctx.getText()).toBe("ok");
  });

  it("returns 404 for a missing asset whether or not a cookie is present", async () => {
    const anon = createMockReqRes({ url: "/assets/nope.js" });
    await app(anon.req, anon.res);
    expect(anon.getStatus()).toBe(404);
    expect(anon.getHeader("content-type")).toBe("text/plain; charset=utf-8");

    const auth = createMockReqRes({
      url: "/assets/nope.js",
      headers: { cookie: "token=x" },
    });
    await app(auth.req, auth.res);
    expect(auth.getStatus()).toBe(404);
    expect(auth.getHeader("content-type")).toBe("text/plain; charset=utf-8");
  });

  it("never serves index.html directly", async () => {
    const ctx = createMockReqRes({ url: "/index.html" });
    await app(ctx.req, ctx.res);
    expect(ctx.getStatus()).toBe(404);
    expect(ctx.getText()).toBe("Not found");
  });

  it("serves text assets pre-compressed with br, gzip, or raw", async () => {
    const br = createMockReqRes({
      url: "/assets/app.js",
      headers: { "accept-encoding": "br, gzip" },
    });
    await app(br.req, br.res);
    expect(br.getHeader("content-encoding")).toBe("br");
    expect(br.getHeader("vary")).toBe("Accept-Encoding");
    expect(brotliDecompressSync(br.getBody()).toString("utf8")).toBe(LARGE_JS);

    const gzip = createMockReqRes({
      url: "/assets/app.js",
      headers: { "accept-encoding": "gzip" },
    });
    await app(gzip.req, gzip.res);
    expect(gzip.getHeader("content-encoding")).toBe("gzip");
    expect(gunzipSync(gzip.getBody()).toString("utf8")).toBe(LARGE_JS);

    const raw = createMockReqRes({ url: "/assets/app.js" });
    await app(raw.req, raw.res);
    expect(raw.getHeader("content-encoding")).toBeUndefined();
    expect(raw.getText()).toBe(LARGE_JS);
  });

  it("marks /assets immutable and other static files hourly", async () => {
    const js = createMockReqRes({ url: "/assets/app.js" });
    await app(js.req, js.res);
    expect(js.getHeader("cache-control")).toBe("public, max-age=31536000, immutable");

    const icon = createMockReqRes({ url: "/icons/icon.png" });
    await app(icon.req, icon.res);
    expect(icon.getHeader("cache-control")).toBe("public, max-age=3600");
    expect(icon.getHeader("content-type")).toBe("image/png");
  });

  it("redirects the root to the preferred locale", async () => {
    const ctx = createMockReqRes({ url: "/", headers: { "accept-language": "zh-CN,zh;q=0.9" } });
    await app(ctx.req, ctx.res);
    expect(ctx.getStatus()).toBe(307);
    expect(ctx.getHeader("location")).toBe("/zh");
  });

  it("redirects anonymous visits to protected pages to login", async () => {
    const ctx = createMockReqRes({ url: "/en/profile" });
    await app(ctx.req, ctx.res);
    expect(ctx.getStatus()).toBe(307);
    expect(ctx.getHeader("location")).toBe("/en/login?from=%2Fen%2Fprofile");
  });

  it("renders the SPA shell with a matching CSP nonce and locale", async () => {
    const ctx = createMockReqRes({
      url: "/zh/profile",
      headers: { cookie: "token=x" },
    });
    await app(ctx.req, ctx.res);
    expect(ctx.getStatus()).toBe(200);
    const csp = String(ctx.getHeader("content-security-policy") ?? "");
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1] ?? "";
    expect(nonce).not.toBe("");
    const html = ctx.getText();
    expect(html).toContain(`<html lang="zh"`);
    expect(html).toContain(`nonce="${nonce}"`);
    expect(html).not.toContain("__CSP_NONCE__");
  });

  it("wires resolved statuses and article head HTML into served pages", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname === "/web/articles/wiring-ok") {
        return new Response(
          JSON.stringify({
            code: 0,
            data: { title: "Wired $& Title", summary: "Summary", slug: "wiring-ok" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ code: 404 }), { status: 404 });
    }) as typeof fetch;

    try {
      const unknown = createMockReqRes({ url: "/en/no-such-page" });
      await app(unknown.req, unknown.res);
      expect(unknown.getStatus()).toBe(404);
      expect(unknown.getText()).toContain('name="robots" content="noindex"');

      const missing = createMockReqRes({ url: "/en/articles/wiring-missing" });
      await app(missing.req, missing.res);
      expect(missing.getStatus()).toBe(404);
      expect(missing.getText()).toContain('name="robots" content="noindex"');

      const found = createMockReqRes({ url: "/en/articles/wiring-ok" });
      await app(found.req, found.res);
      expect(found.getStatus()).toBe(200);
      const html = found.getText();
      expect(html).toContain("<title>Wired $&amp; Title — ArchForgeWeb</title>");
      expect((html.match(/<div id="root">/g) ?? []).length).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

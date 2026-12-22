import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

let server: ViteDevServer;
let baseUrl = "";

beforeAll(async () => {
  server = await createServer({
    root,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false },
  });
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === "object" && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await server?.close();
});

describe("vite dev server", () => {
  it("answers /healthz like the production server", async () => {
    const response = await fetch(`${baseUrl}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("ok");
  });

  it("redirects / to the locale preferred by Accept-Language", async () => {
    const response = await fetch(`${baseUrl}/`, {
      headers: { "accept-language": "zh-CN,zh;q=0.9" },
      redirect: "manual",
    });
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("/zh");
  });

  it("serves the page with the same nonce as its CSP header", async () => {
    const response = await fetch(`${baseUrl}/en`);
    expect(response.status).toBe(200);
    const csp = response.headers.get("content-security-policy") ?? "";
    const header = /'nonce-([^']+)'/.exec(csp)?.[1] ?? "";
    const body = await response.text();
    expect(header).not.toBe("");
    expect(body).toContain(`nonce="${header}"`);
  });

  it("stamps every inline script tag with the header nonce", async () => {
    const response = await fetch(`${baseUrl}/en`);
    const csp = response.headers.get("content-security-policy") ?? "";
    const header = /'nonce-([^']+)'/.exec(csp)?.[1] ?? "";
    const body = await response.text();
    const tags = [...body.matchAll(/<script\b([^>]*)>/g)];
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) {
      expect(tag[1]).toContain(`nonce="${header}"`);
    }
  });

  it("redirects anonymous requests for a protected page to login", async () => {
    const response = await fetch(`${baseUrl}/en/profile`, { redirect: "manual" });
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("/en/login?from=%2Fen%2Fprofile");
  });
});

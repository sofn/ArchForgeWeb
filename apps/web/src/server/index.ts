import { randomBytes } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_LOCALE, isPublicPath, localeFromPath } from "../lib/routes.js";
import { handleBffRequest } from "./bff.js";
import {
  AUTH_COOKIE_TOKEN,
  applyBaseSecurityHeaders,
  buildCsp,
  expectedRequestOrigin,
  headerString,
  parseCookies,
} from "./security.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "../../dist");
const INDEX_HTML_TEMPLATE = readFileSync(path.join(DIST_DIR, "index.html"), "utf8");
const PORT = Number.parseInt(process.env.PORT ?? "3000", 10);
const HOST = process.env.HOSTNAME ?? "0.0.0.0";
const IS_PROD = process.env.NODE_ENV !== "development";

const MIME_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

function resolveStaticFile(pathname: string): string | null {
  const rel = pathname.replace(/^\/+/, "");
  if (!rel || rel.includes("..")) return null;
  const candidate = path.resolve(DIST_DIR, rel);
  if (!candidate.startsWith(DIST_DIR + path.sep)) return null;
  try {
    const info = statSync(candidate);
    if (info.isFile()) return candidate;
  } catch {
    return null;
  }
  return null;
}

const server = createServer(async (req, res) => {
  try {
    const handled = await handleBffRequest(req, res, { isProd: IS_PROD });
    if (handled) return;

    const origin = expectedRequestOrigin(req.headers);
    const url = new URL(req.url ?? "/", origin);
    const pathname = url.pathname;

    // Static built assets
    const staticFile = resolveStaticFile(pathname);
    if (staticFile) {
      const ext = path.extname(staticFile).toLowerCase();
      applyBaseSecurityHeaders(res, { isProd: IS_PROD });
      res.setHeader("Content-Type", MIME_TYPES[ext] ?? "application/octet-stream");
      if (pathname.startsWith("/assets/")) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        res.setHeader("Cache-Control", "public, max-age=3600");
      }
      res.statusCode = 200;
      res.end(readFileSync(staticFile));
      return;
    }

    // Root locale redirect
    if (pathname === "/") {
      const acceptLang = headerString(req.headers["accept-language"]) ?? "";
      const preferred = acceptLang.toLowerCase().startsWith("zh") ? "zh" : DEFAULT_LOCALE;
      res.statusCode = 307;
      res.setHeader("Location", `/${preferred}`);
      res.end();
      return;
    }

    const nonce = randomBytes(16).toString("base64");
    const csp = buildCsp(nonce, !IS_PROD);

    // Server-side auth existence guard on protected pages
    if (!isPublicPath(pathname)) {
      const cookies = parseCookies(headerString(req.headers.cookie));
      if (!cookies[AUTH_COOKIE_TOKEN]) {
        const locale = localeFromPath(pathname);
        applyBaseSecurityHeaders(res, { isProd: IS_PROD, csp });
        res.statusCode = 307;
        res.setHeader("Location", `/${locale}/login?from=${encodeURIComponent(pathname)}`);
        res.end();
        return;
      }
    }

    // SPA HTML response with per-request CSP nonce and locale lang attribute
    const locale = localeFromPath(pathname);
    const html = INDEX_HTML_TEMPLATE.replace(/__CSP_NONCE__/g, nonce)
      .replace(/<html lang="[^"]*"/, `<html lang="${locale}"`)
      .replace(/<script(?![^>]*\bnonce=)/g, `<script nonce="${nonce}"`);

    applyBaseSecurityHeaders(res, { isProd: IS_PROD, csp });
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.statusCode = 200;
    res.end(html);
  } catch (err) {
    console.error("[archforge-web] unhandled server error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ code: 500, message: "Internal server error" }));
    }
  }
});

server.listen(PORT, HOST, () => {
  console.warn(`[archforge-web] listening on http://${HOST}:${PORT}`);
});

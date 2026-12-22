import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";
import { DEFAULT_LOCALE, isKnownPath, isPublicPath, localeFromPath } from "../lib/routes.js";
import { articleLookup, handleBffRequest, publicSiteOrigin } from "./bff.js";
import { resolvePageHead } from "./head.js";
import {
  AUTH_COOKIE_TOKEN,
  applyBaseSecurityHeaders,
  buildCsp,
  expectedRequestOrigin,
  headerString,
  parseCookies,
  stampIndexHtml,
} from "./security.js";

export interface AppOptions {
  distDir: string;
  isProd: boolean;
}

interface StaticAsset {
  body: Buffer;
  contentType: string;
  cacheControl: string;
  compressible: boolean;
  gzip?: Buffer;
  br?: Buffer;
}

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

const COMPRESSIBLE_EXTENSIONS = new Set([".js", ".css", ".json", ".svg", ".txt"]);
const MIN_COMPRESS_BYTES = 1024;

function loadStaticAssets(distDir: string): Map<string, StaticAsset> {
  const assets = new Map<string, StaticAsset>();
  if (!existsSync(distDir)) return assets;

  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(file);
        continue;
      }
      if (!entry.isFile()) continue;
      const relative = path.relative(distDir, file).replace(/\\/g, "/");
      if (relative === "index.html") continue;
      const key = `/${relative}`;
      const ext = path.extname(file).toLowerCase();
      const body = readFileSync(file);
      const compressible = COMPRESSIBLE_EXTENSIONS.has(ext) && body.length >= MIN_COMPRESS_BYTES;
      assets.set(key, {
        body,
        contentType: MIME_TYPES[ext] ?? "application/octet-stream",
        cacheControl: key.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "public, max-age=3600",
        compressible,
        gzip: compressible ? gzipSync(body, { level: 9 }) : undefined,
        br: compressible
          ? brotliCompressSync(body, {
              params: { [zlibConstants.BROTLI_PARAM_QUALITY]: zlibConstants.BROTLI_MAX_QUALITY },
            })
          : undefined,
      });
    }
  };
  walk(distDir);
  return assets;
}

function sendText(res: ServerResponse, status: number, text: string): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end(text);
}

export interface PageRequestOptions {
  isProd: boolean;
  template: string | (() => Promise<string>);
}

/**
 * Handles a non-API page request: root redirect, private-page guard, head
 * resolution and SPA shell rendering. Shared by the production server and the
 * Vite dev plugin so both behave identically.
 */
export async function handlePageRequest(
  req: IncomingMessage,
  res: ServerResponse,
  opts: PageRequestOptions
): Promise<void> {
  const origin = expectedRequestOrigin(req.headers);
  const url = new URL(req.url ?? "/", origin);
  const pathname = url.pathname;

  if (pathname === "/") {
    const acceptLang = headerString(req.headers["accept-language"]) ?? "";
    const preferred = acceptLang.toLowerCase().startsWith("zh") ? "zh" : DEFAULT_LOCALE;
    res.statusCode = 307;
    res.setHeader("Location", `/${preferred}`);
    res.end();
    return;
  }

  const nonce = randomBytes(16).toString("base64");
  const csp = buildCsp(nonce, !opts.isProd);
  const locale = localeFromPath(pathname);

  if (isKnownPath(pathname) && !isPublicPath(pathname)) {
    const cookies = parseCookies(headerString(req.headers.cookie));
    if (!cookies[AUTH_COOKIE_TOKEN]) {
      applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp });
      res.statusCode = 307;
      res.setHeader("Location", `/${locale}/login?from=${encodeURIComponent(pathname)}`);
      res.end();
      return;
    }
  }

  const head = await resolvePageHead(pathname, publicSiteOrigin(origin), articleLookup(req));
  const template = typeof opts.template === "function" ? await opts.template() : opts.template;
  const html = stampIndexHtml(template, nonce, locale, head.html);
  applyBaseSecurityHeaders(res, { isProd: opts.isProd, csp });
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.statusCode = head.status;
  res.end(html);
}

/**
 * Builds the production request handler. Static assets are loaded and
 * pre-compressed once at startup; every request is served from memory.
 */
export function createApp(
  opts: AppOptions
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const assets = loadStaticAssets(opts.distDir);
  const indexTemplate = readFileSync(path.join(opts.distDir, "index.html"), "utf8");

  return async (req, res) => {
    try {
      const method = (req.method ?? "GET").toUpperCase();
      const origin = expectedRequestOrigin(req.headers);
      const url = new URL(req.url ?? "/", origin);
      const pathname = url.pathname;

      const handled = await handleBffRequest(req, res, { isProd: opts.isProd });
      if (handled) return;

      const asset = assets.get(pathname);
      if (asset && (method === "GET" || method === "HEAD")) {
        const acceptEncoding = (headerString(req.headers["accept-encoding"]) ?? "").toLowerCase();
        let body = asset.body;
        let encoding: string | undefined;
        if (asset.br && acceptEncoding.includes("br")) {
          body = asset.br;
          encoding = "br";
        } else if (asset.gzip && acceptEncoding.includes("gzip")) {
          body = asset.gzip;
          encoding = "gzip";
        }
        applyBaseSecurityHeaders(res, { isProd: opts.isProd });
        res.setHeader("Content-Type", asset.contentType);
        res.setHeader("Cache-Control", asset.cacheControl);
        if (encoding) res.setHeader("Content-Encoding", encoding);
        if (asset.compressible) res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("Content-Length", String(body.length));
        res.statusCode = 200;
        res.end(method === "HEAD" ? undefined : body);
        return;
      }

      if (pathname.startsWith("/assets/") || path.extname(pathname) !== "") {
        applyBaseSecurityHeaders(res, { isProd: opts.isProd });
        sendText(res, 404, "Not found");
        return;
      }

      await handlePageRequest(req, res, { isProd: opts.isProd, template: indexTemplate });
    } catch (err) {
      console.error("[archforge-web] unhandled server error:", err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ code: 500, message: "Internal server error" }));
      }
    }
  };
}

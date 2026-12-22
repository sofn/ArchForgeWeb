import "./src/server/load-env.ts";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { DEFAULT_LOCALE, isKnownPath, isPublicPath, localeFromPath } from "./src/lib/routes.ts";
import {
  articleLookup,
  handleBffRequest,
  publicSiteOrigin,
  resolveClientIp,
} from "./src/server/bff.ts";
import { resolvePageHead } from "./src/server/head.ts";
import {
  AUTH_COOKIE_TOKEN,
  applyBaseSecurityHeaders,
  buildCsp,
  expectedRequestOrigin,
  headerString,
  parseCookies,
  stampIndexHtml,
} from "./src/server/security.ts";

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * Mounts the same HttpOnly BFF routes, Nonce CSP, AI bot fence, and route guards
 * into Vite's dev server so `pnpm dev` and `pnpm start` behave identically.
 */
function archforgeBffDevPlugin(): Plugin {
  return {
    name: "archforge-bff-dev",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        try {
          const handled = await handleBffRequest(req, res, { isProd: false });
          if (handled) return;

          const rawUrl = req.url ?? "/";
          const pathname = rawUrl.split("?")[0] ?? "/";

          if (pathname === "/") {
            res.statusCode = 307;
            res.setHeader("Location", `/${DEFAULT_LOCALE}`);
            res.end();
            return;
          }

          // Skip Vite internal modules / static files
          const isPageRequest =
            req.method === "GET" &&
            !pathname.startsWith("/@") &&
            !pathname.startsWith("/src/") &&
            !pathname.startsWith("/node_modules/") &&
            !pathname.startsWith("/icons/") &&
            !/\.[a-z0-9]+$/i.test(pathname);

          if (isPageRequest) {
            const nonce = randomBytes(16).toString("base64");
            const csp = buildCsp(nonce, true);
            const locale = localeFromPath(pathname);

            applyBaseSecurityHeaders(res, { isProd: false, csp });

            if (isKnownPath(pathname) && !isPublicPath(pathname)) {
              const cookies = parseCookies(headerString(req.headers.cookie));
              if (!cookies[AUTH_COOKIE_TOKEN]) {
                res.statusCode = 307;
                res.setHeader("Location", `/${locale}/login?from=${encodeURIComponent(pathname)}`);
                res.end();
                return;
              }
            }

            const head = await resolvePageHead(
              pathname,
              publicSiteOrigin(expectedRequestOrigin(req.headers)),
              resolveClientIp(req),
              articleLookup(req)
            );
            const template = await readFile(path.join(root, "index.html"), "utf8");
            const html = await server.transformIndexHtml(rawUrl, template);
            res.statusCode = head.status;
            res.setHeader("Content-Type", "text/html; charset=utf-8");
            res.setHeader("Cache-Control", "no-store");
            res.end(stampIndexHtml(html, nonce, locale, head.html));
            return;
          }

          next();
        } catch (err) {
          next(err);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), archforgeBffDevPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(root, "./src"),
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react-dom") || id.includes("node_modules/react/")) {
            return "vendor-react";
          }
          if (id.includes("node_modules/react-router")) {
            return "vendor-router";
          }
          if (id.includes("node_modules/@tanstack/")) {
            return "vendor-tanstack";
          }
          if (id.includes("node_modules/@radix-ui/")) {
            return "vendor-radix";
          }
          if (
            id.includes("node_modules/react-markdown") ||
            id.includes("node_modules/rehype-") ||
            id.includes("node_modules/remark-") ||
            id.includes("node_modules/highlight.js") ||
            id.includes("node_modules/lowlight")
          ) {
            return "vendor-markdown";
          }
          return undefined;
        },
      },
    },
  },
});

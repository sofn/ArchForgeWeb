import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { DEFAULT_LOCALE, isPublicPath, localeFromPath } from "./src/lib/routes.ts";
import { handleBffRequest } from "./src/server/bff.ts";
import {
  AUTH_COOKIE_TOKEN,
  applyBaseSecurityHeaders,
  buildCsp,
  headerString,
  parseCookies,
} from "./src/server/security.ts";

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * Mounts the same HttpOnly BFF routes, Nonce CSP, AI bot fence, and route guards
 * into Vite's dev server so `pnpm dev` and `pnpm start` behave identically.
 */
function archforgeBffDevPlugin(): Plugin {
  const nonceByReq = new WeakMap<object, { nonce: string; locale: string }>();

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

            if (!isPublicPath(pathname)) {
              const cookies = parseCookies(headerString(req.headers.cookie));
              if (!cookies[AUTH_COOKIE_TOKEN]) {
                applyBaseSecurityHeaders(res, { isProd: false, csp });
                res.statusCode = 307;
                res.setHeader("Location", `/${locale}/login?from=${encodeURIComponent(pathname)}`);
                res.end();
                return;
              }
            }

            nonceByReq.set(req, { nonce, locale });
            applyBaseSecurityHeaders(res, { isProd: false, csp });
          }

          next();
        } catch (err) {
          next(err);
        }
      });
    },
    transformIndexHtml(html, ctx) {
      const meta = ctx.originalUrl && ctx.server ? undefined : undefined;
      void meta;
      const reqMeta = (ctx as { req?: object }).req
        ? nonceByReq.get((ctx as { req?: object }).req!)
        : undefined;
      const nonce = reqMeta?.nonce ?? randomBytes(16).toString("base64");
      const locale = reqMeta?.locale ?? DEFAULT_LOCALE;
      return html
        .replace(/__CSP_NONCE__/g, nonce)
        .replace(/<html lang="[^"]*"/, `<html lang="${locale}"`)
        .replace(/<script(?![^>]*\bnonce=)/g, `<script nonce="${nonce}"`);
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

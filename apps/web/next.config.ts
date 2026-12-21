import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";
import createNextIntlPlugin from "next-intl/plugin";

interface RemotePattern {
  protocol?: "http" | "https";
  hostname: string;
  port?: string;
  pathname?: string;
}

function getApiRemotePattern(): RemotePattern | null {
  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8081";
  try {
    const url = new URL(baseUrl);
    return {
      protocol: url.protocol.replace(":", "") as "http" | "https",
      hostname: url.hostname,
      port: url.port || undefined,
    };
  } catch {
    return null;
  }
}

const apiRemotePattern = getApiRemotePattern();

const nextConfig: NextConfig = {
  output: "standalone",
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  images: {
    remotePatterns: apiRemotePattern ? [apiRemotePattern] : [],
  },
  async headers() {
    const isProd = process.env.NODE_ENV === "production";
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(isProd
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
            : []),
        ],
      },
      // Pages get their nonce-based CSP from src/proxy.ts. The proxy skips API routes, Next internals,
      // static files and the robots / sitemap / RSS routes: none of them renders HTML, so the documents among them
      // get the strictest policy (an XML feed is a document a browser can render). Never list a page route here —
      // its nonce policy and this one would intersect and block its scripts.
      ...["/api/:path*", "/robots.txt", "/sitemap.xml", "/rss.xml"].map((source) => ({
        source,
        headers: [{ key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" }],
      })),
    ];
  },
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);

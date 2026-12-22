export const LOCALES = ["en", "zh"] as const;
export type AppLocale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = "en";

export const PUBLIC_PATHS = ["/", "/login", "/register", "/forgot-password", "/articles"] as const;
export const PRIVATE_PATHS = [
  "/articles/me",
  "/write",
  "/notifications",
  "/profile",
  "/change-password",
] as const;

// Derived from LOCALES so adding a locale never silently breaks the guard
// regex (a stale pattern would stop stripping the new prefix).
const LOCALE_PREFIX = new RegExp(`^/(${LOCALES.join("|")})(?=/|$)`);

export function stripLocale(pathname: string): string {
  const match = pathname.match(LOCALE_PREFIX);
  if (!match) return pathname || "/";
  const stripped = pathname.slice(match[0].length);
  return stripped.length === 0 ? "/" : stripped;
}

export function isPublicArticleDetail(pathname: string): boolean {
  return /^\/articles\/[^/]+$/.test(pathname) && pathname !== "/articles/me";
}

export function isKnownPath(pathname: string): boolean {
  const path = stripLocale(pathname);
  if ((PUBLIC_PATHS as readonly string[]).includes(path)) return true;
  if ((PRIVATE_PATHS as readonly string[]).includes(path)) return true;
  return isPublicArticleDetail(path);
}

export function isPublicPath(pathname: string): boolean {
  const path = stripLocale(pathname);
  if ((PUBLIC_PATHS as readonly string[]).includes(path)) return true;
  if (isPublicArticleDetail(path)) return true;
  if (path.startsWith("/api/")) return true;
  if (path === "/robots.txt" || path === "/sitemap.xml" || path === "/rss.xml") return true;
  return false;
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validates a client-supplied return path: must stay on this origin, avoid
 * protocol-relative / backslash / control-character tricks, and never point
 * back at the login page (which would loop).
 */
export function safeInternalPath(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  if (hasControlChar(raw)) return null;
  try {
    const parsed = new URL(raw, "http://internal");
    if (parsed.origin !== "http://internal") return null;
    if (stripLocale(parsed.pathname) === "/login") return null;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

export function localeFromPath(pathname: string): AppLocale {
  const first = pathname.split("/").filter(Boolean)[0];
  return LOCALES.includes(first as AppLocale) ? (first as AppLocale) : DEFAULT_LOCALE;
}

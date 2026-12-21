import { LOCALES } from "@/lib/routes";

export function getSiteUrl(): string {
  const procEnv = typeof process !== "undefined" ? process.env : undefined;
  return procEnv?.SITE_URL || procEnv?.VITE_SITE_URL || "http://localhost:3000";
}

export function localeAlternates(path = ""): Record<string, string> {
  const site = getSiteUrl();
  return Object.fromEntries(LOCALES.map((l) => [l, `${site}/${l}${path}`]));
}

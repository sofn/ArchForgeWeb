import { API_BASE } from "@/lib/http/client";

function readAllowedDomainsEnv(): string | undefined {
  const metaEnv =
    typeof import.meta !== "undefined"
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
  return metaEnv?.VITE_ALLOWED_IMAGE_DOMAINS;
}

function currentPageOrigin(): string | undefined {
  const scope = globalThis as {
    window?: { location?: { origin?: string } };
    location?: { origin?: string };
  };
  return scope.window?.location?.origin ?? scope.location?.origin;
}

function getAllowedImageOrigins(): Set<string> {
  const origins = new Set<string>();
  const pageOrigin = currentPageOrigin();
  if (pageOrigin) origins.add(pageOrigin);

  try {
    const url = new URL(API_BASE);
    origins.add(`${url.protocol}//${url.host}`);
  } catch {
    // ignore invalid API_BASE
  }

  const extra = readAllowedDomainsEnv()
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  extra?.forEach((domain) => {
    if (domain.startsWith("http://") || domain.startsWith("https://")) {
      try {
        const url = new URL(domain);
        origins.add(`${url.protocol}//${url.host}`);
      } catch {
        // ignore invalid domain
      }
    } else {
      origins.add(`https://${domain}`);
      origins.add(`http://${domain}`);
    }
  });

  return origins;
}

export function isAllowedImageUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return getAllowedImageOrigins().has(`${parsed.protocol}//${parsed.host}`);
  } catch {
    return false;
  }
}

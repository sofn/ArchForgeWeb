import { API_BASE } from "@/lib/http/client";

function readAllowedDomainsEnv(): string | undefined {
  const metaEnv =
    typeof import.meta !== "undefined"
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
  const procEnv = typeof process !== "undefined" ? process.env : undefined;
  return (
    procEnv?.VITE_ALLOWED_IMAGE_DOMAINS ||
    procEnv?.NEXT_PUBLIC_ALLOWED_IMAGE_DOMAINS ||
    metaEnv?.VITE_ALLOWED_IMAGE_DOMAINS
  );
}

function getAllowedImageOrigins(): Set<string> {
  const origins = new Set<string>();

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

const ALLOWED_IMAGE_ORIGINS = getAllowedImageOrigins();

export function isAllowedImageUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return ALLOWED_IMAGE_ORIGINS.has(`${parsed.protocol}//${parsed.host}`);
  } catch {
    return false;
  }
}

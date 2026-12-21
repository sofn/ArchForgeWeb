import { useCallback, useMemo } from "react";
import { useParams } from "react-router";
import enMessages from "../../../messages/en.json";
import zhMessages from "../../../messages/zh.json";
import { DEFAULT_LOCALE, LOCALES, type AppLocale } from "@/lib/routes";

type Messages = typeof enMessages;

const CATALOGS: Record<AppLocale, Messages> = {
  en: enMessages,
  zh: zhMessages,
};

function resolvePath(obj: unknown, key: string): string | undefined {
  let current: unknown = obj;
  for (const part of key.split(".")) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof current === "string" ? current : undefined;
}

export function translate(
  locale: AppLocale,
  key: string,
  params?: Record<string, string | number>
): string {
  const catalog = CATALOGS[locale] ?? CATALOGS[DEFAULT_LOCALE];
  const raw = resolvePath(catalog, key) ?? resolvePath(CATALOGS[DEFAULT_LOCALE], key) ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, token: string) =>
    token in params ? String(params[token]) : `{${token}}`
  );
}

export function useLocale(): AppLocale {
  const params = useParams<{ locale?: string }>();
  const raw = params.locale;
  return LOCALES.includes(raw as AppLocale) ? (raw as AppLocale) : DEFAULT_LOCALE;
}

export function useI18n(namespace?: string) {
  const locale = useLocale();
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => {
      const fullKey = namespace ? `${namespace}.${key}` : key;
      return translate(locale, fullKey, params);
    },
    [locale, namespace]
  );

  const localePath = useCallback(
    (path: string) => {
      if (!path || path === "/") return `/${locale}`;
      return path.startsWith("/") ? `/${locale}${path}` : `/${locale}/${path}`;
    },
    [locale]
  );

  return useMemo(() => ({ locale, t, localePath }), [locale, t, localePath]);
}

import { LOCALES, PRIVATE_PATHS, isKnownPath, localeFromPath, stripLocale } from "../lib/routes.js";
import { SITE_NAME, siteMeta } from "../lib/site-meta.js";

export interface ArticleMeta {
  title?: string;
  summary?: string;
  slug?: string;
  publishTime?: string;
  coverImageUrl?: string;
}

export interface PageHead {
  status: 200 | 404;
  html: string;
}

/** `null` means the backend says the article does not exist; `undefined` means it could not be asked. */
export type ArticleLookup = (slug: string) => Promise<ArticleMeta | null | undefined>;

const AUTH_PAGES = new Set(["/login", "/register", "/forgot-password"]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function pageUrl(site: string, locale: string, path: string): string {
  return `${site}/${locale}${path === "/" ? "" : path}`;
}

function alternateLinks(site: string, path: string): string {
  return [
    ...LOCALES.map(
      (locale) =>
        `<link rel="alternate" hreflang="${locale}" href="${escapeHtml(pageUrl(site, locale, path))}" />`
    ),
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(pageUrl(site, "en", path))}" />`,
  ].join("\n    ");
}

function defaultHead(locale: "en" | "zh", noindex: boolean): string {
  const meta = siteMeta(locale, "default");
  return [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    ...(noindex ? ['<meta name="robots" content="noindex" />'] : []),
  ].join("\n    ");
}

function staticPageHead(
  site: string,
  locale: "en" | "zh",
  path: string,
  kind: "home" | "articles"
): string {
  const meta = siteMeta(locale, kind);
  const canonical = pageUrl(site, locale, path);
  return [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    alternateLinks(site, path),
  ].join("\n    ");
}

function articleHead(
  site: string,
  locale: "en" | "zh",
  slug: string,
  article: ArticleMeta
): string {
  const title = article.title || slug;
  const summary = article.summary ?? "";
  const path = `/articles/${encodeURIComponent(slug)}`;
  const canonical = pageUrl(site, locale, path);
  const ld = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    description: summary,
    url: canonical,
    ...(article.publishTime ? { datePublished: article.publishTime } : {}),
    ...(article.coverImageUrl ? { image: article.coverImageUrl } : {}),
  };
  const jsonLd = JSON.stringify(ld).replace(/</g, "\\u003c");
  return [
    `<title>${escapeHtml(title)} — ${SITE_NAME}</title>`,
    `<meta name="description" content="${escapeHtml(summary)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
    alternateLinks(site, path),
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(summary)}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    ...(article.coverImageUrl
      ? [`<meta property="og:image" content="${escapeHtml(article.coverImageUrl)}" />`]
      : []),
    `<meta name="twitter:card" content="${article.coverImageUrl ? "summary_large_image" : "summary"}" />`,
    `<script type="application/ld+json">${jsonLd}</script>`,
  ].join("\n    ");
}

/**
 * Decides the HTTP status and `<head>` fragment for a page path. Article bodies
 * remain client-rendered; crawlers see the title, description and structured data.
 */
export async function resolvePageHead(
  pathname: string,
  site: string,
  lookup: ArticleLookup
): Promise<PageHead> {
  const locale = localeFromPath(pathname);
  const path = stripLocale(pathname);
  const normalizedSite = site.replace(/\/+$/, "");

  if (!isKnownPath(pathname)) {
    return { status: 404, html: defaultHead(locale, true) };
  }
  if (AUTH_PAGES.has(path) || (PRIVATE_PATHS as readonly string[]).includes(path)) {
    return { status: 200, html: defaultHead(locale, true) };
  }
  if (path === "/") {
    return { status: 200, html: staticPageHead(normalizedSite, locale, "/", "home") };
  }
  if (path === "/articles") {
    return {
      status: 200,
      html: staticPageHead(normalizedSite, locale, "/articles", "articles"),
    };
  }

  const match = /^\/articles\/([^/]+)$/.exec(path);
  if (!match) {
    return { status: 404, html: defaultHead(locale, true) };
  }
  let slug = match[1] ?? "";
  try {
    slug = decodeURIComponent(slug);
  } catch {
    return { status: 404, html: defaultHead(locale, true) };
  }

  let article: ArticleMeta | null | undefined;
  try {
    article = await lookup(slug);
  } catch {
    article = undefined;
  }
  if (article === null) {
    return { status: 404, html: defaultHead(locale, true) };
  }
  if (article === undefined) {
    return { status: 200, html: defaultHead(locale, false) };
  }
  return {
    status: 200,
    html: articleHead(normalizedSite, locale, slug, article),
  };
}

/** Renders the sitemap XML: four static pages plus every article in both locales. */
export function renderSitemap(site: string, slugs: string[]): string {
  const normalizedSite = site.replace(/\/+$/, "");
  const urls = [
    `${normalizedSite}/en`,
    `${normalizedSite}/zh`,
    `${normalizedSite}/en/articles`,
    `${normalizedSite}/zh/articles`,
  ];
  const seen = new Set<string>();
  for (const slug of slugs) {
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    for (const locale of LOCALES) {
      urls.push(`${normalizedSite}/${locale}/articles/${encodeURIComponent(slug)}`);
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`)
    .join("\n")}\n</urlset>`;
}

/** Builds the sitemap XML, walking at most 50 backend pages. */
export async function buildSitemap(
  site: string,
  listPage: (page: number) => Promise<Array<{ slug?: string }>>,
  pageSize = 100
): Promise<string> {
  const slugs: string[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const list = await listPage(page);
    if (!Array.isArray(list) || list.length === 0) break;
    for (const item of list) {
      const slug = item?.slug;
      if (slug) slugs.push(slug);
    }
    if (list.length < pageSize) break;
  }
  return renderSitemap(site, slugs);
}

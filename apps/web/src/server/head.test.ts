import { describe, expect, it } from "vitest";
import { buildSitemap, resolvePageHead, type ArticleLookup } from "./head";
import { stampIndexHtml } from "./security";

const site = "https://www.example.com";

function lookup(value: Awaited<ReturnType<ArticleLookup>>): ArticleLookup {
  return async () => value;
}

describe("resolvePageHead", () => {
  it("returns 404 with noindex for an unknown path", async () => {
    const head = await resolvePageHead("/en/no-such-page", site, lookup(undefined));
    expect(head.status).toBe(404);
    expect(head.html).toContain("<title>ArchForgeWeb — Modern Community &amp; Workspace</title>");
    expect(head.html).toContain('name="robots" content="noindex"');
  });

  it("returns 200 with noindex for private and auth pages", async () => {
    for (const path of ["/en/profile", "/zh/login", "/en/register", "/en/forgot-password"]) {
      const head = await resolvePageHead(path, site, lookup(undefined));
      expect(head.status).toBe(200);
      expect(head.html).toContain('name="robots" content="noindex"');
    }
  });

  it("emits localized title, canonical and hreflang for home and article lists", async () => {
    const home = await resolvePageHead("/zh", site, lookup(undefined));
    expect(home.status).toBe(200);
    expect(home.html).toContain("<title>ArchForgeWeb — 首页</title>");
    expect(home.html).toContain('<link rel="canonical" href="https://www.example.com/zh" />');
    expect(home.html).toContain(
      '<link rel="alternate" hreflang="en" href="https://www.example.com/en" />'
    );
    expect(home.html).toContain('hreflang="x-default"');

    const list = await resolvePageHead("/en/articles", site, lookup(undefined));
    expect(list.status).toBe(200);
    expect(list.html).toContain("<title>Articles — ArchForgeWeb</title>");
    expect(list.html).toContain(
      '<link rel="canonical" href="https://www.example.com/en/articles" />'
    );
  });

  it("renders an article head with escaped title, canonical, hreflang, Open Graph and JSON-LD", async () => {
    const head = await resolvePageHead(
      "/zh/articles/hello",
      site,
      lookup({
        title: "Hello <b>World</b>",
        summary: "A summary",
        slug: "hello",
        publishTime: "2026-12-01T10:00:00",
      })
    );
    expect(head.status).toBe(200);
    expect(head.html).toContain("<title>Hello &lt;b&gt;World&lt;/b&gt; — ArchForgeWeb</title>");
    expect(head.html).toContain(
      '<link rel="canonical" href="https://www.example.com/zh/articles/hello" />'
    );
    expect(head.html).toContain(
      '<link rel="alternate" hreflang="en" href="https://www.example.com/en/articles/hello" />'
    );
    expect(head.html).toContain(
      '<meta property="og:title" content="Hello &lt;b&gt;World&lt;/b&gt;" />'
    );
    expect(head.html).toContain('<script type="application/ld+json">');
    expect(head.html).toContain('"@context":"https://schema.org"');
    expect(head.html).toContain('"@type":"Article"');
  });

  it("returns 404 when the backend says the article does not exist", async () => {
    const head = await resolvePageHead("/en/articles/nope", site, lookup(null));
    expect(head.status).toBe(404);
    expect(head.html).toContain('name="robots" content="noindex"');
  });

  it("falls back to the default head when the article lookup is unavailable", async () => {
    const head = await resolvePageHead("/en/articles/nope", site, lookup(undefined));
    expect(head.status).toBe(200);
    expect(head.html).toContain("ArchForgeWeb");
    expect(head.html).not.toContain('content="noindex"');

    const throwing = await resolvePageHead("/en/articles/nope", site, async () => {
      throw new Error("backend down");
    });
    expect(throwing.status).toBe(200);
  });
});

describe("buildSitemap", () => {
  it("lists static pages and every article in both locales", async () => {
    const xml = await buildSitemap(
      site,
      async () => [{ slug: "hello" }, { slug: "second post" }],
      100
    );
    expect(xml).toContain("<loc>https://www.example.com/en</loc>");
    expect(xml).toContain("<loc>https://www.example.com/zh/articles</loc>");
    expect(xml).toContain("<loc>https://www.example.com/en/articles/hello</loc>");
    expect(xml).toContain("<loc>https://www.example.com/zh/articles/hello</loc>");
    expect(xml).toContain("<loc>https://www.example.com/en/articles/second%20post</loc>");
    expect((xml.match(/<loc>/g) ?? []).length).toBe(8);
  });

  it("walks additional pages until a short page", async () => {
    const pages: number[] = [];
    const xml = await buildSitemap(
      site,
      async (page) => {
        pages.push(page);
        return page === 1 ? [{ slug: "a" }, { slug: "b" }] : [];
      },
      2
    );
    expect(pages).toEqual([1, 2]);
    expect((xml.match(/<loc>/g) ?? []).length).toBe(8);
  });
});

describe("stampIndexHtml head handling", () => {
  it("replaces the marked head segment and stamps JSON-LD scripts", () => {
    const template =
      '<html lang="en"><head><!--head:start--><title>Old</title><!--head:end--></head><body><script type="application/ld+json">{}</script></body></html>';
    const html = stampIndexHtml(template, "abc", "zh", "<title>New</title>");
    expect(html).toContain('<html lang="zh"');
    expect(html).toContain("<title>New</title>");
    expect(html).not.toContain("<title>Old</title>");
    expect(html).toContain('<script nonce="abc" type="application/ld+json">');
  });

  it("inserts dollar sequences in head HTML literally", () => {
    const template =
      '<html lang="en"><head><!--head:start--><title>Old</title><!--head:end--></head><body><div id="root"></div><script type="module" src="/assets/app.js"></script></body></html>';
    const title = "The $& trick and $$ savings $' $\" $<name>";
    const html = stampIndexHtml(template, "abc", "en", `<title>${title}</title>`);
    expect(html).toContain(`<title>${title}</title>`);
    expect(html).not.toContain("<title>Old</title>");
    expect((html.match(/<div id="root">/g) ?? []).length).toBe(1);
    expect((html.match(/<html/g) ?? []).length).toBe(1);
  });
});

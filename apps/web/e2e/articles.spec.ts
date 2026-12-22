import { test, expect } from "@playwright/test";

const categories = [
  { id: 1, name: "Engineering", articleCount: 1 },
  { id: 2, name: "Product", articleCount: 0 },
];

const summary = {
  id: 10,
  title: "Hello ArchForge",
  slug: "hello-archforge",
  summary: "A stubbed article summary",
  categoryId: 1,
  categoryName: "Engineering",
  publishTime: "2026-12-01T10:00:00",
  coverImageUrl: null,
};

const detail = {
  ...summary,
  content: "# Hello ArchForge\n\nStubbed article body.",
};

async function stubApi(page: import("@playwright/test").Page) {
  await page.route("**/api/proxy/web/**", async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    if (pathname === "/api/proxy/web/categories") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ code: 0, message: "ok", data: categories }),
      });
      return;
    }
    if (pathname === "/api/proxy/web/articles") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          code: 0,
          message: "ok",
          data: { list: [summary], total: 1, currentPage: 1, pageSize: 12 },
        }),
      });
      return;
    }
    if (pathname.startsWith("/api/proxy/web/articles/")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ code: 0, message: "ok", data: detail }),
      });
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ code: 404, message: "Not found" }),
    });
  });
}

test.describe("articles", () => {
  test("lists articles and opens an article detail", async ({ page }) => {
    await stubApi(page);
    await page.goto("/en/articles");
    await expect(page.getByRole("heading", { name: "All Articles" })).toBeVisible();
    await expect(page.getByPlaceholder("Search articles")).toBeVisible();

    const firstCard = page.locator('a[href*="/articles/"]').first();
    await expect(firstCard).toBeVisible();
    const title = await firstCard.locator("h3").textContent();

    await firstCard.click();
    await expect(page).toHaveURL(/\/en\/articles\/hello-archforge/);
    await expect(page.getByRole("heading", { name: "Hello ArchForge" }).first()).toBeVisible();
    await expect(page).toHaveTitle("Hello ArchForge — ArchForgeWeb");
    if (title) {
      await expect(page.getByText(title.trim()).first()).toBeVisible();
    }

    await page.getByRole("link", { name: "Login", exact: true }).click();
    await expect(page).toHaveURL(/\/en\/login$/);
    await expect(page).toHaveTitle("ArchForgeWeb — Modern Community & Workspace");
  });

  test("missing chunks answer 404 instead of the HTML shell", async ({ request }) => {
    const response = await request.get("/assets/missing-chunk.js");
    expect(response.status()).toBe(404);
    expect(response.headers()["content-type"]).toContain("text/plain");
  });
});

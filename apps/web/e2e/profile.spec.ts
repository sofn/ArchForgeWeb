import { expect, test, type Page } from "@playwright/test";

const profile = {
  userId: 5,
  username: "demo",
  nickname: "Original name",
  avatar: "",
  email: "demo@example.com",
};

async function stubProfile(page: Page, failSave = false) {
  let saved = { ...profile };
  const writes: unknown[] = [];
  await page.route("**/saved-avatar.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE2kAAAAASUVORK5CYII=",
        "base64"
      ),
    })
  );
  await page.context().addCookies([
    { name: "token", value: "fixture", domain: "127.0.0.1", path: "/", httpOnly: true },
    { name: "hasSession", value: "1", domain: "127.0.0.1", path: "/" },
  ]);
  await page.route("**/api/proxy/web/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/api/proxy/web/user/profile") {
      if (route.request().method() === "PUT") {
        const data = route.request().postDataJSON() as { nickname: string; avatar: string };
        writes.push(data);
        if (failSave) {
          await route.fulfill({ status: 400, json: { detail: "Profile save failed" } });
          return;
        }
        saved = { ...saved, ...data };
        await route.fulfill({ json: { code: 0, message: "ok", data: true } });
      } else {
        await route.fulfill({ json: { code: 0, message: "ok", data: saved } });
      }
      return;
    }
    if (pathname === "/api/proxy/web/file/upload") {
      await route.fulfill({ json: { code: 0, message: "ok", data: { url: "/saved-avatar.png" } } });
      return;
    }
    await route.fulfill({ json: { code: 0, message: "ok", data: [] } });
  });
  return {
    writes,
    current: () => saved,
    failSaves: (value: boolean) => {
      failSave = value;
    },
  };
}

test("nickname is persisted before success and survives reload", async ({ page }) => {
  const state = await stubProfile(page);
  await page.goto("/en/profile");
  await expect(page.getByLabel("Nickname")).toHaveValue("Original name");
  await page.getByLabel("Nickname").fill("Updated name");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByText("Profile saved", { exact: true })).toBeVisible();
  expect(state.writes).toEqual([{ nickname: "Updated name", avatar: "" }]);
  await page.reload();
  await expect(page.getByLabel("Nickname")).toHaveValue("Updated name");
  await expect(page.getByRole("heading", { name: "Updated name", exact: true })).toBeVisible();
});

test("failed saves preserve the server profile and do not show success", async ({ page }) => {
  const state = await stubProfile(page, true);
  await page.goto("/en/profile");
  await expect(page.getByLabel("Nickname")).toHaveValue("Original name");
  await page.getByLabel("Nickname").fill("Rejected name");
  await page.getByRole("button", { name: "Save profile", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Profile save failed");
  await expect(page.getByText("Profile saved", { exact: true })).toHaveCount(0);
  expect(state.current().nickname).toBe("Original name");
  await page.reload();
  await expect(page.getByLabel("Nickname")).toHaveValue("Original name");
});

test("uploaded avatar is saved to the profile before it is displayed", async ({ page }) => {
  const state = await stubProfile(page);
  await page.goto("/en/profile");
  await expect(page.getByLabel("Nickname")).toHaveValue("Original name");
  await page.locator('input[type="file"]').setInputFiles({
    name: "avatar.png",
    mimeType: "image/png",
    buffer: Buffer.from("fixture image"),
  });
  await expect(page.getByText("Profile saved", { exact: true })).toBeVisible();
  expect(state.writes).toEqual([{ nickname: "Original name", avatar: "/saved-avatar.png" }]);
  expect(state.current().avatar).toBe("/saved-avatar.png");
  await expect(
    page.getByRole("main").getByRole("img", { name: "Original name", exact: true })
  ).toHaveAttribute("src", "/saved-avatar.png");
  await page.reload();
  await expect(
    page.getByRole("main").getByRole("img", { name: "Original name", exact: true })
  ).toHaveAttribute("src", "/saved-avatar.png");
});

test("a failed avatar save can retry the same file without changing the old profile", async ({
  page,
}) => {
  const state = await stubProfile(page, true);
  const file = { name: "avatar.png", mimeType: "image/png", buffer: Buffer.from("fixture image") };
  await page.goto("/en/profile");
  await expect(page.getByLabel("Nickname")).toHaveValue("Original name");
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByText("Profile save failed", { exact: true })).toBeVisible();
  expect(state.current().avatar).toBe("");
  await expect(page.locator('input[type="file"]')).toHaveValue("");
  state.failSaves(false);
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByText("Profile saved", { exact: true })).toBeVisible();
  expect(state.writes).toHaveLength(2);
  await expect(
    page.getByRole("main").getByRole("img", { name: "Original name", exact: true })
  ).toHaveAttribute("src", "/saved-avatar.png");
});

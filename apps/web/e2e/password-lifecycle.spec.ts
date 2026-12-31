import { expect, test, type BrowserContext, type Page } from "@playwright/test";

interface LifecycleState {
  username: string;
  currentPassword: string;
  restricted: boolean;
}

async function addSessionCookies(context: BrowserContext): Promise<void> {
  await context.addCookies([
    { name: "token", value: "fixture-token", domain: "127.0.0.1", path: "/", httpOnly: true },
    {
      name: "tokenName",
      value: "Authorization",
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
    },
    {
      name: "refreshToken",
      value: "fixture-refresh",
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
    },
    { name: "hasSession", value: "1", domain: "127.0.0.1", path: "/" },
  ]);
}

function watchPageErrors(page: Page): { pageErrors: string[]; cspViolations: string[] } {
  const pageErrors: string[] = [];
  const cspViolations: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error" && /content security policy/i.test(msg.text())) {
      cspViolations.push(msg.text());
    }
  });
  return { pageErrors, cspViolations };
}

async function stubLifecycleBackend(page: Page, initial?: Partial<LifecycleState>) {
  const state: LifecycleState = {
    username: "lifecycle-user",
    currentPassword: "Initial1a",
    restricted: true,
    ...initial,
  };

  await page.route("**/api/auth/login", async (route) => {
    const body = route.request().postDataJSON() as { username: string; password: string };
    if (body.username !== state.username || body.password !== state.currentPassword) {
      await route.fulfill({
        status: 401,
        json: { code: 401, message: "Invalid username or password" },
      });
      return;
    }
    await addSessionCookies(page.context());
    await route.fulfill({
      status: 200,
      json: {
        code: 0,
        message: "ok",
        data: {
          userId: 21,
          username: state.username,
          nickname: "Lifecycle",
          avatar: "",
          passwordChangeRequired: state.restricted,
        },
      },
    });
  });

  await page.route("**/api/auth/logout", async (route) => {
    await page.context().clearCookies();
    await route.fulfill({ status: 200, json: { code: 0, message: "ok", data: true } });
  });

  await page.route("**/api/proxy/web/**", async (route) => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (pathname === "/api/proxy/web/user/profile") {
      await route.fulfill({
        status: 200,
        json: {
          code: 0,
          message: "ok",
          data: {
            userId: 21,
            username: state.username,
            nickname: "Lifecycle",
            avatar: "",
            passwordChangeRequired: state.restricted,
          },
        },
      });
      return;
    }
    if (pathname === "/api/proxy/web/user/change-password") {
      const body = request.postDataJSON() as {
        oldPassword: string;
        newPassword: string;
        confirmPassword: string;
      };
      if (body.oldPassword !== state.currentPassword) {
        await route.fulfill({
          status: 400,
          json: { code: 400, message: "Old password is incorrect" },
        });
        return;
      }
      if (body.newPassword === state.currentPassword || body.newPassword !== body.confirmPassword) {
        await route.fulfill({
          status: 400,
          json: { code: 10, message: "New password must differ from the current password" },
        });
        return;
      }
      state.currentPassword = body.newPassword;
      state.restricted = false;
      await page.context().clearCookies();
      await route.fulfill({ status: 200, json: { code: 0, message: "ok", data: true } });
      return;
    }
    await route.fulfill({ status: 200, json: { code: 0, message: "ok", data: { list: [] } } });
  });

  return state;
}

test("restricted login forces password change, survives reload and re-login with new password", async ({
  page,
}) => {
  const errors = watchPageErrors(page);
  await stubLifecycleBackend(page);

  await page.goto("/en/login?from=%2Fen%2Fprofile");
  await page.getByLabel("Username").fill("lifecycle-user");
  await page.getByLabel("Password", { exact: true }).fill("Initial1a");
  await page.getByRole("button", { name: "Login", exact: true }).click();

  await expect(page).toHaveURL(/\/en\/change-password$/);
  await expect(page.getByText(/Change your password before continuing/)).toBeVisible();
  await expect(
    page.getByRole("main").getByRole("button", { name: "Sign out", exact: true })
  ).toBeVisible();

  const cookiesBefore = await page.context().cookies();
  expect(cookiesBefore.find((c) => c.name === "hasSession")?.value).toBe("1");
  expect(cookiesBefore.find((c) => c.name === "token")?.httpOnly).toBe(true);
  const visibleCookies = await page.evaluate(() => document.cookie);
  expect(visibleCookies).toContain("hasSession=1");
  expect(visibleCookies).not.toContain("token=");

  await page.goto("/en/profile");
  await expect(page).toHaveURL(/\/en\/change-password$/);
  await page.goto("/en/articles/me");
  await expect(page).toHaveURL(/\/en\/change-password$/);

  await page.reload();
  await expect(page).toHaveURL(/\/en\/change-password$/);
  await expect(page.getByText(/Change your password before continuing/)).toBeVisible();

  await page.getByLabel("Old Password").fill("WrongOld1");
  await page.getByLabel("New Password", { exact: true }).fill("NewPassw0rd");
  await page.getByLabel("Confirm New Password").fill("NewPassw0rd");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(page.getByText("Old password is incorrect")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/change-password$/);
  const cookiesAfterFailure = await page.context().cookies();
  expect(cookiesAfterFailure.some((c) => c.name === "token")).toBe(true);
  expect(cookiesAfterFailure.some((c) => c.name === "hasSession")).toBe(true);

  await page.getByLabel("Old Password").fill("Initial1a");
  await page.getByLabel("New Password", { exact: true }).fill("NewPassw0rd");
  await page.getByLabel("Confirm New Password").fill("NewPassw0rd");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();

  await expect(page).toHaveURL(/\/en\/login$/);
  const cookiesAfterSuccess = await page.context().cookies();
  expect(
    cookiesAfterSuccess.filter((c) =>
      ["token", "tokenName", "refreshToken", "hasSession"].includes(c.name)
    )
  ).toHaveLength(0);

  await page.getByLabel("Username").fill("lifecycle-user");
  await page.getByLabel("Password", { exact: true }).fill("Initial1a");
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await expect(page.getByText("Invalid username or password")).toBeVisible();
  await expect(page).toHaveURL(/\/en\/login$/);

  await page.getByLabel("Username").fill("lifecycle-user");
  await page.getByLabel("Password", { exact: true }).fill("NewPassw0rd");
  await page.getByRole("button", { name: "Login", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/?$/);
  await page.goto("/en/profile");
  await expect(page.getByLabel("Nickname")).toHaveValue("Lifecycle");

  expect(errors.pageErrors).toEqual([]);
  expect(errors.cspViolations).toEqual([]);
});

test("admin reset on reload redirects existing session and restricted logout clears cookies", async ({
  page,
}) => {
  const errors = watchPageErrors(page);
  const state = await stubLifecycleBackend(page, { restricted: false });
  await addSessionCookies(page.context());

  await page.goto("/en/profile");
  await expect(page.getByLabel("Nickname")).toHaveValue("Lifecycle");

  state.restricted = true;
  await page.reload();
  await expect(page).toHaveURL(/\/en\/change-password$/);
  await expect(page.getByText(/Change your password before continuing/)).toBeVisible();

  await page.goto("/en/login");
  await expect(page).toHaveURL(/\/en\/change-password$/);

  await page.getByRole("main").getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/login$/);
  const cookiesAfterLogout = await page.context().cookies();
  expect(cookiesAfterLogout.some((c) => c.name === "hasSession")).toBe(false);

  expect(errors.pageErrors).toEqual([]);
  expect(errors.cspViolations).toEqual([]);
});

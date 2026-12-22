import { test, expect } from "@playwright/test";

test.describe("content security policy", () => {
  test("every inline script carries the CSP nonce and nothing violates the policy", async ({
    page,
  }) => {
    const violations: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && /content security policy/i.test(msg.text())) {
        violations.push(msg.text());
      }
    });

    const response = await page.goto("/en");
    expect(response).not.toBeNull();
    const csp = response?.headers()["content-security-policy"] ?? "";
    expect(csp, "production responses must carry a CSP header").toContain("script-src");

    await page.waitForLoadState("domcontentloaded");

    const inlineWithoutNonce = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLScriptElement>("script:not([src])"))
        .filter((script) => !script.nonce)
        .map((script) => (script.textContent ?? "").slice(0, 80))
    );
    expect(inlineWithoutNonce, "inline scripts missing a nonce").toEqual([]);
    expect(violations).toEqual([]);
  });
});

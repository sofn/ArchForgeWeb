import { afterEach, describe, expect, it, vi } from "vitest";
import { isAllowedImageUrl } from "./image";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("isAllowedImageUrl", () => {
  it("rejects empty, non-http, and foreign hosts", () => {
    expect(isAllowedImageUrl("")).toBe(false);
    expect(isAllowedImageUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedImageUrl("https://evil.example/x.png")).toBe(false);
  });

  it("allows the configured API origin", () => {
    expect(isAllowedImageUrl("http://localhost:8081/web/file/1")).toBe(true);
  });

  it("allows the site's own origin, whatever the bundle was built with", () => {
    vi.stubGlobal("window", { location: { origin: "https://www.example.com" } });
    expect(isAllowedImageUrl("https://www.example.com/api/proxy/web/file/1")).toBe(true);
    expect(isAllowedImageUrl("https://cdn.example.com/cover.png")).toBe(false);
  });
});

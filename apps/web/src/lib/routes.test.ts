import { describe, expect, it } from "vitest";
import { isKnownPath, isPublicPath, safeInternalPath, stripLocale } from "./routes";

describe("stripLocale", () => {
  it("removes /en and /zh prefixes", () => {
    expect(stripLocale("/en")).toBe("/");
    expect(stripLocale("/zh/articles")).toBe("/articles");
    expect(stripLocale("/articles")).toBe("/articles");
  });
});

describe("isPublicPath", () => {
  it("allows marketing and auth routes with or without locale", () => {
    expect(isPublicPath("/")).toBe(true);
    expect(isPublicPath("/en")).toBe(true);
    expect(isPublicPath("/zh/login")).toBe(true);
    expect(isPublicPath("/articles")).toBe(true);
    expect(isPublicPath("/en/articles/hello-world")).toBe(true);
    expect(isPublicPath("/register")).toBe(true);
    expect(isPublicPath("/forgot-password")).toBe(true);
  });

  it("protects personal routes", () => {
    expect(isPublicPath("/profile")).toBe(false);
    expect(isPublicPath("/en/articles/me")).toBe(false);
    expect(isPublicPath("/zh/write")).toBe(false);
    expect(isPublicPath("/notifications")).toBe(false);
    expect(isPublicPath("/change-password")).toBe(false);
  });

  it("has no special cases left over from the previous framework", () => {
    expect(isPublicPath("/_next/static/chunk.js")).toBe(false);
    expect(isPublicPath("/favicon.ico")).toBe(false);
  });
});

describe("isKnownPath", () => {
  it("recognizes every public, private and article-detail route", () => {
    expect(isKnownPath("/en")).toBe(true);
    expect(isKnownPath("/en/articles/hello-world")).toBe(true);
    expect(isKnownPath("/en/profile")).toBe(true);
    expect(isKnownPath("/zh/change-password")).toBe(true);
    expect(isKnownPath("/en/no-such-page")).toBe(false);
    expect(isKnownPath("/api/whatever")).toBe(false);
  });
});

describe("safeInternalPath", () => {
  it("accepts same-origin paths and preserves the query", () => {
    expect(safeInternalPath("/en/profile?tab=1")).toBe("/en/profile?tab=1");
    expect(safeInternalPath("/zh/articles/hello-world")).toBe("/zh/articles/hello-world");
  });

  it("rejects external, protocol-relative, control-character and login targets", () => {
    expect(safeInternalPath(undefined)).toBeNull();
    expect(safeInternalPath("https://evil.example/x")).toBeNull();
    expect(safeInternalPath("//evil.example")).toBeNull();
    expect(safeInternalPath("/\\evil.example")).toBeNull();
    expect(safeInternalPath("/\t/evil.example")).toBeNull();
    expect(safeInternalPath("/en/login?from=%2Fen%2Fprofile")).toBeNull();
  });
});

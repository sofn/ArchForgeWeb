import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { authLandingPath, restrictedLandingGuard } from "./password-lifecycle";

const localePath = (path: string) => `/en${path === "/" ? "" : path}`;

describe("password lifecycle route helpers", () => {
  it("routes restricted landings to change-password and ordinary landings to fallback", () => {
    expect(authLandingPath(true, "/en/write", localePath)).toBe("/en/change-password");
    expect(authLandingPath(false, "/en/write", localePath)).toBe("/en/write");
    expect(authLandingPath(undefined, "/en", localePath)).toBe("/en");
  });

  it("builds the change-password Navigate element only for restricted sessions", () => {
    const element = restrictedLandingGuard(true, true, localePath);
    expect(element).not.toBeNull();
    expect(renderToStaticMarkup(createElement(MemoryRouter, null, element))).toBe("");
    expect(restrictedLandingGuard(false, true, localePath)).toBeNull();
    expect(restrictedLandingGuard(true, false, localePath)).toBeNull();
  });
});

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ThemeProvider } from "./ThemeProvider";

describe("ThemeProvider", () => {
  it("puts the CSP nonce on the no-flash inline script", () => {
    /* eslint-disable-next-line react/no-children-prop -- React 19 types require `children`
       in the props object while the lint rule wants varargs; a node-env test cannot use JSX. */
    const html = renderToString(createElement(ThemeProvider, { nonce: "test-nonce", children: createElement("div") }));
    expect(html).toContain("<script");
    expect(html).toContain('nonce="test-nonce"');
  });
});

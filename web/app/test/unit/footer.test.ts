// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

// The footer's Docs and Source (D16): in the browser and VS Code builds,
// links; in the desktop app, whose one window must not leave the app, the
// same addresses as text, with no link to follow.

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";

import { AppFooter } from "../../src/components/AppFooter.tsx";

const DOCS = "https://starboard.uijig.com";
const SOURCE = "https://github.com/c65llc/starboard";

afterEach(() => {
  render(null, document.body);
});

const footer = () => document.querySelector("footer.app-footer") as HTMLElement;

describe("the footer", () => {
  it("links to the docs and the source in the browser", async () => {
    await act(() => render(h(AppFooter, { externalLinks: true }), document.body));
    const hrefs = [...footer().querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual([DOCS, SOURCE]);
  });

  it("in the desktop app shows the docs' and the source's addresses as text, with no link out", async () => {
    await act(() => render(h(AppFooter, { externalLinks: false }), document.body));
    expect(footer().querySelectorAll("a")).toHaveLength(0);
    const text = footer().textContent ?? "";
    expect(text).toContain(DOCS);
    expect(text).toContain(SOURCE);
    // No link in it leaves the app.
    const out = [...document.querySelectorAll("a[href]")].filter((a) => /^[a-z][a-z0-9+.-]*:/i.test(a.getAttribute("href") ?? ""));
    expect(out).toEqual([]);
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { afterEach, describe, expect, it } from "vitest";
import { PathText } from "../../src/components/ScreenRefs.tsx";

afterEach(() => render(null, document.body));

describe("PathText", () => {
  it("should offer a break after each slash and before each dot, keeping the text whole", () => {
    render(h("p", null, h(PathText, { path: "ios/Trip/DayScreen.kt" })), document.body);
    const p = document.querySelector("p");
    expect(p?.textContent).toBe("ios/Trip/DayScreen.kt");
    expect(p?.querySelectorAll("wbr")).toHaveLength(3);
  });
});

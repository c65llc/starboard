// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import type { Ruling, Screen } from "@c65llc/starboard-core";
import { afterEach, describe, expect, it } from "vitest";
import { PathText, ScreenRefs } from "../../src/components/ScreenRefs.tsx";
import { holdsDemo } from "../../src/demo.ts";
import { app } from "../../src/store.ts";
import { MemoryHost } from "../../src/host/memory.ts";

afterEach(() => render(null, document.body));

describe("PathText", () => {
  it("should offer a break after each slash and before each dot, keeping the text whole", () => {
    render(h("p", null, h(PathText, { path: "ios/Trip/DayScreen.kt" })), document.body);
    const p = document.querySelector("p");
    expect(p?.textContent).toBe("ios/Trip/DayScreen.kt");
    expect(p?.querySelectorAll("wbr")).toHaveLength(3);
  });
});

describe("ScreenRefs' rulings", () => {
  const region = { name: "tabs", children: [], item: null };
  const screen = { id: "trip.timeline", files: {}, layout: [region], layouts: {}, edges: [] } as unknown as Screen;
  const rulings: Ruling[] = [
    { id: "tab-bar", noun: "Tab bar", status: "ruled", cites: [{ screen: "trip.timeline", regions: ["tabs"] }] },
    { id: "sheet", noun: "Sheet", status: "proposed", cites: [{ screen: "trip.detail", regions: [] }] },
  ];
  const draw = (given?: Ruling[]): string[] => {
    render(null, document.body);
    render(h(ScreenRefs, { screen, flows: [], rulings: given }), document.body);
    return [...document.querySelectorAll("h2")].map((title) => title.textContent ?? "");
  };

  it("should list the rulings that cite this screen, each a link to Gantry", () => {
    expect(draw(rulings)).toContain("Rulings that cite it");
    const links = [...document.querySelectorAll<HTMLAnchorElement>("a")];
    expect(links.map((link) => link.href)).toEqual(["https://gantry.uijig.com/app/#/ruling/tab-bar"]);
    expect(links[0]?.closest("li")?.textContent).toBe("Tab bar (open in Gantry, in a new tab) · ruled · tabs");
    expect(draw()).not.toContain("Rulings that cite it");
    expect(draw(rulings.slice(1))).not.toContain("Rulings that cite it");
  });

  it("should say which cited regions the screen does not have", () => {
    draw([{ id: "tab-bar", noun: "Tab bar", status: "ruled", cites: [{ screen: "trip.timeline", regions: ["tabs", "old-tabs"] }] }]);
    expect([...document.querySelectorAll(".field__problem")].map((p) => p.textContent)).toEqual(["This screen has no region old-tabs now. Change the ruling in Gantry."]);
  });

  it("should link the demo that is open, not the one in the address", () => {
    const before = app.host.value;
    history.replaceState(null, "", "/app/?demo=calendar");
    app.host.value = holdsDemo(new MemoryHost({}, { name: "calendar" }), "calendar");
    draw(rulings);
    expect(document.querySelector("a")?.href).toBe("https://gantry.uijig.com/app/?demo=calendar#/ruling/tab-bar");
    app.host.value = new MemoryHost({}, { name: "calendar" });
    draw(rulings);
    expect(document.querySelector("a")?.href).toBe("https://gantry.uijig.com/app/#/ruling/tab-bar");
    app.host.value = before;
    history.replaceState(null, "", "/");
  });

  it("should name a ruling without a link where no Gantry holds this project", () => {
    const before = app.host.value;
    const panel = new MemoryHost({}, { name: "One" });
    Object.defineProperty(panel, "kind", { value: "vscode" });
    app.host.value = panel;
    draw(rulings);
    expect(document.querySelector("a")).toBeNull();
    expect(document.body.textContent).toContain("Tab bar · ruled · tabs");
    app.host.value = before;
  });
});

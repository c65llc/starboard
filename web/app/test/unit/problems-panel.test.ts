// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Diagnostic, Model } from "@c65llc/starboard-core";

import { route } from "../../src/router.ts";
import type { Route } from "../../src/router.ts";
import { app } from "../../src/store.ts";
import { hereIn, ProblemsPanel } from "../../src/views/ProblemsPanel.tsx";

const registry = "docs/flows/screens.yaml";
const model = {
  screens: [{ id: "a.one", layout: [], layouts: {}, edges: [] }, { id: "a.two", layout: [], layouts: {}, edges: [] }],
  flows: [{ id: "f", file: "docs/flows/flows/f.md" }],
  widgets: [],
} as unknown as Model;
const finding = (message: string, path: string, file = registry): Diagnostic => ({ rule: "r", severity: "error", file, line: 1, message, path }) as unknown as Diagnostic;
const original = { lint: app.lint.value, model: app.model.value, route: route.value };

beforeEach(() => {
  app.model.value = model;
});
afterEach(() => {
  render(null, document.body);
  app.lint.value = original.lint;
  app.model.value = original.model;
  route.value = original.route;
});

const show = (at: Route, diagnostics: Diagnostic[]) => {
  app.lint.value = { diagnostics, errors: diagnostics.length, warnings: 0, passed: diagnostics.length === 0 };
  return act(() => render(h(ProblemsPanel, { route: at }), document.body));
};

it("puts the ones about the view showing first", async () => {
  await show({ name: "screens", screen: "a.two", problems: true }, [finding("Elsewhere's", "screens.a.one"), finding("This one's", "screens.a.two")]);
  expect([...document.querySelectorAll("h3")].map((heading) => heading.textContent)).toEqual(["On this screen", "Elsewhere"]);
  const text = document.body.textContent ?? "";
  expect(text.indexOf("This one's")).toBeLessThan(text.indexOf("Elsewhere's"));
});

it("offers no fix when there is none to make, and takes the focus", async () => {
  await show({ name: "gallery", problems: true }, []);
  expect(document.body.textContent).toContain("the project lints clean");
  expect(document.body.textContent).not.toContain("automatically");
  expect(document.activeElement?.getAttribute("role")).toBe("dialog");
});

it("closes on Escape to the view it was opened over", async () => {
  await show({ name: "map", screen: "a.one", problems: true }, []);
  await act(() => void document.querySelector("[role=dialog]")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(route.value).toEqual({ name: "map", screen: "a.one" });
});

it("knows what each view is of", () => {
  const names = (["gallery", "flows"] as const).map((name) => hereIn({ name }, model, registry));
  expect(names).toEqual([null, null]);
  expect(hereIn({ name: "map" }, model, registry)).toBeNull();
  expect(hereIn({ name: "screens" }, model, registry)?.isHere(finding("x", "screens.a.one"))).toBe(true);
  const flow = hereIn({ name: "flowWalk", flow: "f" }, model, registry);
  expect(flow?.name).toBe("On this flow");
  expect(flow?.isHere(finding("x", "", "docs/flows/flows/f.md"))).toBe(true);
  expect(hereIn({ name: "widgets", widget: "row" }, model, registry)?.name).toBe("On this widget");
});

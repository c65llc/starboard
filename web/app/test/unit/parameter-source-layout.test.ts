// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { createNodeCore } from "@c65llc/starboard-core/node";
import type { Files } from "@c65llc/starboard-core";
import { expect, it, vi } from "vitest";
import { createMemoryHost } from "../../src/host/memory.ts";
import { createState } from "../../src/state.ts";
import { layoutSourceValue } from "../../src/screens/logic.ts";

const registry = "docs/flows/screens.yaml";
const files: Files = {
  "starboard.yaml": "version: 1\ncontent: docs/flows\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [plans]\n",
  [registry]: `screens:
  plans.home:
    title: Plans
    area: plans
    presentation: root
    layout:
      - region: root
        kind: column
        children:
          - {region: direct, kind: action, to: plans.home, params: {count: 9007199254740993, enabled: true, literal: "20", decimal: 1.0, day: 2026-12-13, unusual: .nan}}
          - region: navigation
            kind: menu
            items:
              - {label: Home, to: plans.home, params: {count: 20, enabled: false, literal: "20"}}
          - region: entries
            kind: list
            item: {kind: action, to: plans.home, params: {count: 21}}
          - {region: instance, widget: linked-action, set: {choose: {params: {count: 22, enabled: true, literal: "22"}}}}
widgets:
  linked-action:
    title: Linked action
    layout:
      - {region: choose, kind: action, to: plans.home, params: {count: 23, enabled: false, literal: "23"}}
`,
};

it("copies a complete screen override through the real WASM core without changing scalar values or shared definitions", async () => {
  const core = createNodeCore();
  try {
    const source = { ...files, ...await core.format(files) };
    const original = await core.model(source);
    const screen = original.screens[0];
    expect(screen).toBeDefined();
    if (!screen) throw new Error("The fixture must expose plans.home");
    const copied = await core.edit(source, [{ op: "set", screen: "plans.home", path: "", key: "layouts.web-wide", valueSource: layoutSourceValue(screen.layout) }]);
    const reopened = await core.model({ ...source, ...copied.files });
    const after = reopened.screens[0];
    if (!after) throw new Error("The edited fixture must retain plans.home");
    const beforeRoot = screen.layout[0];
    if (!beforeRoot) throw new Error("The shared layout must retain its root");
    const afterRoot = after.layouts["web-wide"]?.[0];
    if (!afterRoot) throw new Error("The copied layout must expose its root");
    expect(afterRoot.children[0]?.paramsSource).toEqual(beforeRoot.children[0]?.paramsSource);
    expect(afterRoot.children[0]?.paramsSource?.["count"]).toBe('!!int "9007199254740993"');
    expect(afterRoot.children[1]?.items[0]?.paramsSource).toEqual(beforeRoot.children[1]?.items[0]?.paramsSource);
    expect(afterRoot.children[2]?.item?.paramsSource).toEqual(beforeRoot.children[2]?.item?.paramsSource);
    expect(afterRoot.children[3]?.set["choose"]?.paramsSource).toEqual(beforeRoot.children[3]?.set["choose"]?.paramsSource);
    expect(after.layout).toEqual(screen.layout);
    expect(reopened.widgets.map(widget => ({ ...widget, line: 0, layout: layoutSourceValue(widget.layout) }))).toEqual(original.widgets.map(widget => ({ ...widget, line: 0, layout: layoutSourceValue(widget.layout) })));
    expect(copied.files[registry]).not.toContain("paramsSource");
    const reverted = await core.edit({ ...source, ...copied.files }, [{ op: "set", screen: "plans.home", key: "layouts.web-wide", value: null }]);
    const restored = await core.model({ ...source, ...copied.files, ...reverted.files });
    expect(restored.screens[0]?.layouts).toEqual({});
    expect(restored.screens[0]?.layout).toEqual(screen.layout);
  } finally { core.close(); }
});


it.each([
  { name: "invalid key", source: '{"Count": 20}' },
  { name: "nested value", source: '{"count": {"nested": 20}}' },
  { name: "null value", source: '{"count": null}' },
  { name: "non-mapping parameters", source: '[20]' },
])("refuses $name in a source-valued screen edit without writes", async ({ source: valueSource }) => {
  const core = createNodeCore();
  try {
    const source = { ...files, ...await core.format(files) };
    const host = createMemoryHost(source, { name: "parameter validation" });
    const write = vi.spyOn(host, "write");
    const state = createState(core);
    await state.open(host);
    await expect(state.applyEdit([{ op: "set", screen: "plans.home", path: "layout[0].children[0]", key: "params", valueSource }])).rejects.toThrow(/Fix.*try again/);
    expect(state.files.value).toEqual(source);
    expect(await host.readAll()).toEqual(source);
    expect(state.dirty.value.size).toBe(0);
    expect(write).not.toHaveBeenCalled();
  } finally { core.close(); }
});

it("refuses source parameters after removing their link in the same transaction", async () => {
  const core = createNodeCore();
  try {
    const source = { ...files, ...await core.format(files) };
    const host = createMemoryHost(source, { name: "parameter link" });
    const write = vi.spyOn(host, "write");
    const state = createState(core);
    await state.open(host);
    await expect(state.applyEdit([
      { op: "set", screen: "plans.home", path: "layout[0].children[0]", key: "to", value: null },
      { op: "set", screen: "plans.home", path: "layout[0].children[0]", key: "params", valueSource: '{"count": 20}' },
    ])).rejects.toThrow(/needs a to/);
    expect(state.files.value).toEqual(source);
    expect(await host.readAll()).toEqual(source);
    expect(write).not.toHaveBeenCalled();
  } finally { core.close(); }
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// screens/canvas.ts against the real starboard.wasm: the places it finds on
// core's drawing are places core takes. Two things the canvas leans on that
// only core can say: an empty container is drawn with an axis (without one
// it would have no slot to drop into), and a list's item, when it is a
// container, is a place to move into, as `to: layout[N].item` (#38). Needs
// `make build wasm` (web/core/dist/), as lint-parity.test.ts does.

import { createClient } from "@c65llc/starboard-core";
import type { Files, Region, StarboardCore } from "@c65llc/starboard-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { nodeTransport } from "@c65llc/starboard-core/node";
import { canvasProject, EMPTY } from "../../e2e/fixtures/canvas.ts";
import { REGISTRY } from "../../e2e/helpers.ts";
import { slots } from "../../src/screens/canvas.ts";

const ITEMS = "demo.items";

/** The canvas project plus a screen whose list's item is a section holding one region. */
function project(): Files {
  const files = canvasProject();
  files[REGISTRY] +=
    `  ${ITEMS}:\n    title: Items\n    area: demo\n    purpose: A list whose item is a container.\n    presentation: root\n    layout:\n` +
    `      - {region: lone, kind: text, label: Lone}\n` +
    `      - region: entries\n        kind: list\n` +
    `        item:\n          kind: section\n          label: Entry\n          children:\n            - {region: when, kind: text, label: When}\n`;
  return files;
}

/** find is the region at path in a screen's layout tree, a list's item included. */
function find(list: Region[], path: string): Region | undefined {
  for (const r of list) {
    if (r.path === path) return r;
    const hit = find(r.children, path) ?? (r.item ? (r.item.path === path ? r.item : find(r.item.children, path)) : undefined);
    if (hit) return hit;
  }
  return undefined;
}

describe("the canvas's places, as core draws and edits them", () => {
  let core: StarboardCore;
  const files = project();

  beforeAll(() => {
    core = createClient(nodeTransport());
  });
  afterAll(() => core.close());

  const layoutOf = async (f: Files, id: string) => {
    const screen = (await core.model(f)).screens.find((s) => s.id === id);
    if (!screen) throw new Error(`no screen ${id}`);
    return screen.layout;
  };

  it("an empty container is drawn with an axis, so it has a slot, and a region moved there lands at the slot's path", async () => {
    const drawn = await core.renderLayout(files, EMPTY, "phone");
    const hollow = drawn.regions.find((b) => b.path === "layout[1]");
    expect(hollow?.shown).toBe(true);
    expect(hollow?.axis).not.toBe("");

    const layout = await layoutOf(files, EMPTY);
    const into = slots(drawn, layout, "", "layout[0]").filter((s) => s.into === "layout[1]");
    expect(into).toHaveLength(1);
    const slot = into[0];
    if (!slot) throw new Error("no slot");
    expect(slot.inside).toBe(false);

    const edit = await core.edit(files, [{ op: "moveRegionTo", screen: EMPTY, path: "layout[0]", to: slot.into, index: slot.index }]);
    const after = await layoutOf({ ...files, ...edit.files }, EMPTY);
    expect(find(after, slot.path)?.name).toBe("intro");
  });

  it("a list's container item is drawn with an axis; core takes `to: layout[N].item`, and the region lands at the slot's path", async () => {
    const drawn = await core.renderLayout(files, ITEMS, "phone");
    const item = drawn.regions.find((b) => b.path === "layout[1].item");
    expect(item?.shown).toBe(true);
    expect(item?.axis).not.toBe("");

    const layout = await layoutOf(files, ITEMS);
    const into = slots(drawn, layout, "", "layout[0]").filter((s) => s.into === "layout[1].item");
    expect(into.map((s) => s.index)).toEqual([0, 1]);
    // After the item's one child: the place a drop below it is.
    const slot = into[1];
    if (!slot) throw new Error("no slot");
    expect(slot.path).toBe("layout[0].item.children[1]");

    const edit = await core.edit(files, [{ op: "moveRegionTo", screen: ITEMS, path: "layout[0]", to: slot.into, index: slot.index }]);
    const after = await layoutOf({ ...files, ...edit.files }, ITEMS);
    expect(find(after, slot.path)?.name).toBe("lone");
    expect(after.map((r) => r.name)).toEqual(["entries"]);
    expect(after[0]?.item?.children.map((r) => r.name)).toEqual(["when", "lone"]);
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { createNodeCore } from "@c65llc/starboard-core/node";
import { expect, it, vi } from "vitest";
import { createMemoryHost } from "../../src/host/memory.ts";
import { parameterRows, parameterSource } from "../../src/screens/parameters.ts";
import { createState } from "../../src/state.ts";

const registry = "docs/flows/screens.yaml";
const fixture = {
  "starboard.yaml": "version: 1\nplatforms:\n  web: {formFactors: [web-wide]}\nareas: [plans]\n",
  [registry]: "screens:\n  plans.home:\n    title: Plans\n    area: plans\n    presentation: root\n    layout:\n      - {region: choose, kind: action, to: plans.home, params: {count: 20}}\n",
};

it.each([
  { name: "comma", value: "20, extra: true" },
  { name: "line feed", value: "20,\nextra: true" },
  { name: "carriage return", value: "20,\rextra: true" },
  { name: "next line", value: "20,\u0085extra: true" },
  { name: "line separator", value: "20,\u2028extra: true" },
  { name: "paragraph separator", value: "20,\u2029extra: true" },
])("refuses injected peer parameters via $name without host writes", async ({ value }) => {
  const core = createNodeCore();
  try {
    const files = { ...fixture, ...await core.format(fixture) };
    const host = createMemoryHost(files, { name: "scalar boundaries" });
    const write = vi.spyOn(host, "write");
    const state = createState(core);
    await state.open(host);
    const draft = parameterSource([{ name: "count", value }], "plans.home");
    if ("problem" in draft) throw new Error(draft.problem);
    await expect(state.applyEdit([{ op: "set", screen: "plans.home", path: "layout[0]", key: "params", valueSource: draft.source }])).rejects.toThrow();
    expect(await host.readAll()).toEqual(files);
    expect(state.files.value).toEqual(files);
    expect(write).not.toHaveBeenCalled();
  } finally { core.close(); }
});

it.each([
  { value: '"20, extra: true"', source: '!!str "20, extra: true"' },
  { value: "9007199254740993", source: '!!int "9007199254740993"' },
])("saves one legitimate scalar $value without extra parameters", async ({ value, source }) => {
  const core = createNodeCore();
  try {
    const files = { ...fixture, ...await core.format(fixture) };
    const host = createMemoryHost(files, { name: "single scalar" });
    const state = createState(core);
    await state.open(host);
    const draft = parameterSource([{ name: "count", value }], "plans.home");
    if ("problem" in draft) throw new Error(draft.problem);
    await state.applyEdit([{ op: "set", screen: "plans.home", path: "layout[0]", key: "params", valueSource: draft.source }]);
    const model = await core.model(await host.readAll());
    expect(model.screens[0]?.layout[0]?.paramsSource).toEqual({ count: source });
  } finally { core.close(); }
});

it.each(["\u2028", "\u2029"])("preserves quoted Unicode separator %j in edited and legacy drafts", async (separator) => {
  const core = createNodeCore();
  try {
    const text = `before${separator}after`;
    for (const rows of [[{ name: "count", value: JSON.stringify(text) }], parameterRows({ count: text })]) {
      const files = { ...fixture, ...await core.format(fixture) };
      const host = createMemoryHost(files, { name: "Unicode scalar" });
      const state = createState(core);
      await state.open(host);
      const draft = parameterSource(rows, "plans.home");
      if ("problem" in draft) throw new Error(draft.problem);
      await state.applyEdit([{ op: "set", screen: "plans.home", path: "layout[0]", key: "params", valueSource: draft.source }]);
      const model = await core.model(await host.readAll());
      expect(model.screens[0]?.layout[0]?.params).toEqual({ count: text });
      const reopened = createState(core);
      await reopened.open(host);
      expect(reopened.model.value?.screens[0]?.layout[0]?.params).toEqual({ count: text });
    }
  } finally { core.close(); }
});

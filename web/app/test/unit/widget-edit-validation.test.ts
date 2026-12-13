// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Diagnostic, EditOp, Files, LintResult, Model } from "@c65llc/starboard-core";
import { describe, expect, it, vi } from "vitest";
import { createNodeCore } from "@c65llc/starboard-core/node";

import { createMemoryHost } from "../../src/host/memory.ts";
import { createState } from "../../src/state.ts";
import { InvalidWidgetEdit } from "../../src/edits/validate.ts";
import type { StateCore } from "../../src/state.ts";

const registry = "docs/flows/screens.yaml";
const files: Files = { "starboard.yaml": "version: 1\n", [registry]: "screens: {}\n" };
const widgetOp: EditOp = { op: "set", widget: "toolbar", path: "layout[0]", key: "label", value: "New title" };
const finding: Diagnostic = { rule: "widget-cycle", severity: "error", file: registry, path: "widgets.toolbar.layout[0]", line: 3, message: "Widget toolbar refers to itself." };
const lint = (diagnostics: Diagnostic[]): LintResult => ({ diagnostics, errors: diagnostics.filter(d => d.severity === "error").length, warnings: diagnostics.filter(d => d.severity === "warn").length, passed: !diagnostics.some(d => d.severity === "error") });

function coreWith(before: Diagnostic[] = [], after: Diagnostic[] = []): StateCore {
  return {
    edit: vi.fn(async (source: Files) => ({ files: { [registry]: `${source[registry]}# edited\n` }, diagnostics: after })),
    lint: vi.fn(async () => lint(before)),
    model: vi.fn(async (): Promise<Model> => ({ screens: [], flows: [], areas: [], idPattern: "", refPattern: "", flowIdPattern: "", flowKeys: [], kinds: [], presentations: [], widgets: [], styleRoles: [], kindInfo: [] })),
    fix: vi.fn(async () => ({ write: {}, remove: [] })),
    format: vi.fn(async () => { throw new Error("Unexpected format call during widget edit validation"); }),
    generate: vi.fn(async () => { throw new Error("Unexpected generate call during widget edit validation"); }),
  };
}

async function opened(core: StateCore) {
  const host = createMemoryHost(files, { name: "widgets" });
  const write = vi.spyOn(host, "write");
  const state = createState(core);
  await state.open(host);
  return { host, state, write };
}

describe("widget edit validation before a save", () => {
  it.each([
    { missing: "title", definition: "    title: Toolbar\n", set: { layout: [{ region: "root", kind: "text", label: "Hello" }], title: null } },
    { missing: "layout", definition: "    layout: [{region: root, kind: text, label: Hello}]\n", set: { title: "Toolbar", layout: null } },
  ])("refuses replacing an existing schema failure with missing $missing at the same widget path", async ({ missing, definition, set }) => {
    const core = createNodeCore();
    const source: Files = {
      "starboard.yaml": "version: 1\ncontent: docs/flows\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [home]\n",
      [registry]: "widgets:\n  toolbar:\n" + definition,
    };
    try {
      const host = createMemoryHost(source, { name: "schema identity" });
      const write = vi.spyOn(host, "write");
      const state = createState(core);
      await state.open(host);
      const changed = vi.fn();
      const ops: EditOp[] = Object.entries(set).map(([key, value]) => ({ op: "set", widget: "toolbar", key, value }));
      await expect(state.applyEdit(ops, changed)).rejects.toThrow(`.${missing} is required`);
      expect(state.files.value).toEqual(source);
      expect(await host.readAll()).toEqual(source);
      expect(state.dirty.value.size).toBe(0);
      expect(write).not.toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalled();
    } finally { core.close(); }
  });

  it("preserves an existing schema constraint when only source lines and its repair hint change", async () => {
    const original = { ...finding, rule: "schema-invalid", path: "widgets.toolbar", message: "widget toolbar is already defined on line 3; remove its earlier definition" };
    const updated = { ...original, line: 20, message: "widget toolbar is already defined on line 8; choose the remaining definition" };
    const { state, write } = await opened(coreWith([original], [updated]));
    expect(await state.applyEdit([widgetOp])).toBe("saved");
    expect(write).toHaveBeenCalledOnce();
  });

  it.each(["widget-cycle", "schema-invalid"])("refuses a newly introduced %s without changing files, dirty state or history", async rule => {
    const { host, state, write } = await opened(coreWith([], [{ ...finding, rule }]));
    const changed = vi.fn();
    await expect(state.applyEdit([widgetOp], changed)).rejects.toThrow(/Fix.*try again/);
    expect(state.files.value).toEqual(files);
    expect(await host.readAll()).toEqual(files);
    expect(state.dirty.value.size).toBe(0);
    expect(write).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it("allows existing unrelated errors, even when formatting moves their line", async () => {
    const existing = { ...finding, path: "screens.other", message: "An unrelated existing error." };
    const { state, write } = await opened(coreWith([existing], [{ ...existing, line: 40 }]));
    // Validation must read the queued files, rather than this possibly stale derived signal.
    state.lint.value = lint([]);
    expect(await state.applyEdit([widgetOp])).toBe("saved");
    expect(write).toHaveBeenCalledOnce();
  });

  it("allows a valid widget addition when real core updates an unrelated unknown-widget suggestion", async () => {
    const core = createNodeCore();
    const source = {
      "starboard.yaml": "version: 1\ncontent: docs/flows\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [home]\n",
      [registry]: "screens:\n  home.main:\n    title: Home\n    area: home\n    presentation: root\n    layout:\n      - {region: missing, widget: not-defined}\n",
    };
    try {
      const state = createState(core);
      await state.open(createMemoryHost(source, { name: "unrelated error" }));
      const before = state.lint.value?.diagnostics.filter(d => d.severity === "error") ?? [];
      expect(before.map(d => d.rule)).toEqual(["widget-unknown"]);
      const ops: EditOp[] = [{ op: "addWidget", value: { id: "toolbar", title: "Toolbar", layout: [{ region: "root", kind: "text", label: "Hello" }] } }];
      const raw = await core.edit(source, ops);
      const after = raw.diagnostics.filter(d => d.severity === "error");
      expect(after.map(d => [d.rule, d.file, d.path])).toEqual(before.map(d => [d.rule, d.file, d.path]));
      expect(after[0]?.message).not.toBe(before[0]?.message);
      expect(await state.applyEdit(ops)).toBe("saved");
      expect(state.model.value?.widgets.map(w => w.id)).toContain("toolbar");
      expect(state.lint.value?.errors).toBe(1);
    } finally {
      core.close();
    }
  });

  it("allows new warnings while preserving the canonical edit result", async () => {
    const { state } = await opened(coreWith([], [{ ...finding, severity: "warn" }]));
    expect(await state.applyEdit([widgetOp])).toBe("saved");
    expect(state.files.value[registry]).toBe(`${files[registry]}# edited\n`);
  });

  it("does not hide an additional error with the same diagnostic identity", async () => {
    const { state, write } = await opened(coreWith([finding], [finding, { ...finding, line: 6 }]));
    await expect(state.applyEdit([widgetOp])).rejects.toThrow("widget-cycle");
    expect(write).not.toHaveBeenCalled();
  });

  it("treats a former warning promoted to an error as a newly introduced error", async () => {
    const { state, write } = await opened(coreWith([{ ...finding, severity: "warn" }], [finding]));
    await expect(state.applyEdit([widgetOp])).rejects.toThrow("widget-cycle");
    expect(write).not.toHaveBeenCalled();
  });

  it("rejects a new error even when another existing error was fixed", async () => {
    const old = { ...finding, rule: "unknown-region-kind", message: "An old kind error." };
    const { state, write } = await opened(coreWith([old], [finding]));
    await expect(state.applyEdit([widgetOp])).rejects.toThrow("Widget toolbar refers to itself");
    expect(write).not.toHaveBeenCalled();
  });

  it("checks addWidget as well as edits of an existing definition", async () => {
    const { state, write } = await opened(coreWith([], [finding]));
    await expect(state.applyEdit([{ op: "addWidget", value: { id: "toolbar", layout: [] } }])).rejects.toThrow("widget-cycle");
    expect(write).not.toHaveBeenCalled();
  });

  it("preserves source repair and screen edit semantics", async () => {
    const core = coreWith([], [finding]);
    const { state } = await opened(core);
    expect(await state.applyEdit([{ op: "set", screen: "home", path: "layout[0]", key: "label", value: "New title" }])).toBe("saved");
    expect(await state.applyChanges({ [registry]: "# source repair\n" })).toBe("saved");
  });

  it("treats an empty widget scope as a screen edit, as core does", async () => {
    const { state } = await opened(coreWith([], [finding]));
    expect(await state.applyEdit([{ ...widgetOp, widget: "", screen: "home" }])).toBe("saved");
  });

  it("preserves core's original refusal", async () => {
    const core = coreWith();
    const refusal = new Error("The base widget is read-only; edit its base.");
    vi.mocked(core.edit).mockRejectedValueOnce(refusal);
    const { state, write } = await opened(core);
    await expect(state.applyEdit([widgetOp])).rejects.toBe(refusal);
    expect(write).not.toHaveBeenCalled();
  });

  it("discards a late validation response after another project opened", async () => {
    const core = coreWith();
    const { state, write } = await opened(core);
    const first = state.files.value;
    let release!: (value: LintResult) => void;
    let entered!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    const gate = new Promise<LintResult>(resolve => { release = resolve; });
    vi.mocked(core.lint).mockImplementation(async source => {
      if (source !== first) return lint([]);
      entered();
      return gate;
    });
    const changed = vi.fn();
    const pending = state.applyEdit([widgetOp], changed);
    await started;
    const otherFiles = { ...files, [registry]: "# another project\n" };
    await state.open(createMemoryHost(otherFiles, { name: "other" }));
    release(lint([]));
    expect(await pending).toBe("discarded");
    expect(state.files.value).toEqual(otherFiles);
    expect(write).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it("does not write when baseline validation fails", async () => {
    const core = coreWith();
    const { state, write } = await opened(core);
    const refusal = new Error("The project could not be read; reopen it.");
    vi.mocked(core.lint).mockRejectedValueOnce(refusal);
    await expect(state.applyEdit([widgetOp])).rejects.toBe(refusal);
    expect(write).not.toHaveBeenCalled();
    expect(state.files.value).toEqual(files);
  });
});


const structuralSource: Files = {
  "starboard.yaml": "version: 1\ncontent: docs/flows\nplatforms:\n  web:\n    formFactors: [web-wide]\nareas: [home]\n",
  [registry]: "widgets:\n  toolbar:\n    title: Toolbar\n    layout:\n      - region: root\n        kind: column\n        children:\n          - {region: first, kind: text, label: First}\n          - {region: missing, widget: not-defined}\n          - {region: last, kind: text, label: Last}\n",
};

describe("existing diagnostics across structural widget edits", () => {
  it.each<{ name: string; ops: EditOp[] }>([
    { name: "remove an earlier sibling", ops: [{ op: "removeRegion", widget: "toolbar", path: "layout[0].children[0]" }] },
    { name: "insert an earlier sibling", ops: [{ op: "insertRegion", widget: "toolbar", path: "layout[0]", index: 0, value: { region: "new-first", kind: "text" } }] },
    { name: "move an earlier sibling", ops: [{ op: "moveRegion", widget: "toolbar", path: "layout[0].children[0]", index: 2 }] },
    { name: "move the region with the existing error", ops: [{ op: "moveRegion", widget: "toolbar", path: "layout[0].children[1]", index: 0 }] },
    { name: "reorder through a structured subtree edit", ops: [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [{ region: "missing", widget: "not-defined" }, { region: "first", kind: "text" }] }] },
  ])("allows $name without treating a shifted error path as new", async ({ ops }) => {
    const core = createNodeCore();
    try {
      const source = { ...structuralSource, ...await core.format(structuralSource) };
      const state = createState(core);
      await state.open(createMemoryHost(source, { name: "structural repair" }));
      const before = state.lint.value?.diagnostics.find(d => d.rule === "widget-unknown");
      const raw = await core.edit(source, ops);
      const after = raw.diagnostics.find(d => d.rule === "widget-unknown");
      expect(before).toBeDefined();
      expect(after).toBeDefined();
      expect(after?.path).not.toBe(before?.path);
      expect(await state.applyEdit(ops)).toBe("saved");
      expect(state.lint.value?.diagnostics.filter(d => d.rule === "widget-unknown")).toHaveLength(1);
    } finally { core.close(); }
  });

  it("refuses a new invalid region replacing a removed invalid region at the same index", async () => {
    const core = createNodeCore();
    try {
      const source = { ...structuralSource, ...await core.format(structuralSource) };
      const state = createState(core);
      await state.open(createMemoryHost(source, { name: "new error" }));
      const ops: EditOp[] = [
        { op: "removeRegion", widget: "toolbar", path: "layout[0].children[1]" },
        { op: "insertRegion", widget: "toolbar", path: "layout[0]", index: 1, value: { region: "new-invalid", widget: "still-not-defined" } },
      ];
      const before = state.lint.value?.diagnostics.find(d => d.rule === "widget-unknown");
      const raw = await core.edit(source, ops);
      expect(raw.diagnostics.find(d => d.rule === "widget-unknown")?.path).toBe(before?.path);
      await expect(state.applyEdit(ops)).rejects.toThrow("widget-unknown");
      expect(state.files.value).toEqual(source);
    } finally { core.close(); }
  });
});


it.each([
  { name: "move an invalid named region to another container", children: [
    { region: "left", kind: "section", children: [{ region: "missing", widget: "not-defined" }] },
    { region: "right", kind: "section", children: [] },
  ], operation: { op: "moveRegionTo", widget: "toolbar", path: "layout[0].children[0].children[0]", to: "layout[0].children[1]", index: 0 } as EditOp },
  { name: "shift a list with a nameless invalid item template", children: [
    { region: "first", kind: "text" }, { region: "rows", kind: "list", item: { widget: "not-defined" } },
  ], operation: { op: "removeRegion", widget: "toolbar", path: "layout[0].children[0]" } as EditOp },
])("allows $name without creating a new diagnostic", async ({ children, operation }) => {
  const core = createNodeCore();
  try {
    const prepared = await core.edit(structuralSource, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: children }]);
    const source = { ...structuralSource, ...prepared.files };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "nested repair" }));
    expect(state.lint.value?.diagnostics.filter(d => d.rule === "widget-unknown")).toHaveLength(1);
    expect(await state.applyEdit([operation])).toBe("saved");
    expect(state.lint.value?.diagnostics.filter(d => d.rule === "widget-unknown")).toHaveLength(1);
  } finally { core.close(); }
});


it("does not transfer an anonymous template error to a newly introduced owning list", async () => {
  const core = createNodeCore();
  try {
    const initial = await core.edit(structuralSource, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [
      { region: "old-list", kind: "list", item: { widget: "not-defined" } },
    ] }]);
    const source = { ...structuralSource, ...initial.files };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "template owners" }));
    const ops: EditOp[] = [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [
      { region: "old-list", kind: "list", item: { kind: "text", label: "Fixed" } },
      { region: "new-list", kind: "list", item: { widget: "not-defined" } },
    ] }];
    const after = await core.edit(source, ops);
    expect(state.lint.value?.diagnostics.filter(d => d.rule === "widget-unknown")).toHaveLength(1);
    expect(after.diagnostics.filter(d => d.rule === "widget-unknown")).toHaveLength(1);
    await expect(state.applyEdit(ops)).rejects.toThrow("widget-unknown");
    expect(state.files.value).toEqual(source);
  } finally { core.close(); }
});


it("saves a valid shared edit and keeps derived wireframe staleness visible for regeneration", async () => {
  const core = createNodeCore();
  try {
    const project: Files = {
      "starboard.yaml": structuralSource["starboard.yaml"] ?? "",
      [registry]: "screens:\n  home.main:\n    title: Home\n    area: home\n    presentation: root\n    layout:\n      - {region: bar, widget: toolbar}\nwidgets:\n  toolbar:\n    title: Toolbar\n    layout:\n      - {region: title, kind: text, label: Before}\n",
    };
    const generated = await core.fix(project);
    const source = { ...project, ...generated.write };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "clean generated references" }));
    expect(state.lint.value?.errors).toBe(0);
    const ops: EditOp[] = [{ op: "set", widget: "toolbar", path: "layout[0]", key: "label", value: "After" }];
    const preview = await core.edit(source, ops);
    const stale = preview.diagnostics.filter(d => d.severity === "error");
    expect(stale.length).toBeGreaterThan(0);
    expect(stale.every(d => d.rule === "generated-stale")).toBe(true);
    expect(await state.applyEdit(ops)).toBe("saved");
    expect(state.files.value[registry]).toContain("label: After");
    expect(state.lint.value?.diagnostics.some(d => d.rule === "generated-stale")).toBe(true);
    for (const d of stale) expect(state.files.value[d.file]).toBe(source[d.file]);
  } finally { core.close(); }
});


it("keeps an existing anonymous item error on its owner when unrelated properties change", async () => {
  const core = createNodeCore();
  try {
    const initial = await core.edit(structuralSource, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [
      { region: "rows", kind: "list", item: { widget: "not-defined", requires: "old" } },
    ] }]);
    const source = { ...structuralSource, ...initial.files };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "template property repair" }));
    const ops: EditOp[] = [{ op: "set", widget: "toolbar", path: "layout[0].children[0]", key: "item", value: { widget: "not-defined", requires: "new" } }];
    const after = await core.edit(source, ops);
    expect(state.lint.value?.diagnostics.filter(d => d.severity === "error").map(d => d.rule)).toEqual(["widget-unknown"]);
    expect(after.diagnostics.filter(d => d.severity === "error").map(d => d.rule)).toEqual(["widget-unknown"]);
    expect(await state.applyEdit(ops)).toBe("saved");
    expect(state.files.value[registry]).toContain("requires: new");
    expect(state.lint.value?.diagnostics.filter(d => d.rule === "widget-unknown")).toHaveLength(1);
  } finally { core.close(); }
});


it.each([
  { name: "remove a scalar child before an unknown widget", children: ["invalid", { region: "missing", widget: "not-defined" }], path: "layout[0]", key: "children", value: [{ region: "missing", widget: "not-defined" }], beforeErrors: 2 },
  { name: "remove a scalar child before an invalid status", children: ["invalid", { region: "invalid", kind: "text", status: "invalid" }], path: "layout[0]", key: "children", value: [{ region: "invalid", kind: "text", status: "invalid" }], beforeErrors: 2 },
  { name: "remove a malformed child before an unknown widget", children: [null, { region: "missing", widget: "not-defined" }], path: "layout[0]", key: "children", value: [{ region: "missing", widget: "not-defined" }], beforeErrors: 3 },
  { name: "remove a malformed child before an invalid status", children: [null, { region: "invalid", kind: "text", status: "invalid" }], path: "layout[0]", key: "children", value: [{ region: "invalid", kind: "text", status: "invalid" }], beforeErrors: 3 },
  { name: "rename a navigation item with an existing invalid status", children: [{ region: "navigation", kind: "menu", items: [{ label: "Old", status: "invalid" }] }], path: "layout[0].children[0]", key: "items", value: [{ label: "New", status: "invalid" }], beforeErrors: 1 },
])("allows source repair to $name without classifying an existing error as new", async ({ children, path, key, value, beforeErrors }) => {
  const core = createNodeCore();
  try {
    const initial = await core.edit(structuralSource, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: children }]);
    const source = { ...structuralSource, ...initial.files };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "source identity repair" }));
    const ops: EditOp[] = [{ op: "set", widget: "toolbar", path, key, value }];
    const after = await core.edit(source, ops);
    expect(state.lint.value?.diagnostics.filter(d => d.severity === "error")).toHaveLength(beforeErrors);
    expect(after.diagnostics.filter(d => d.severity === "error")).toHaveLength(1);
    expect(await state.applyEdit(ops)).toBe("saved");
  } finally { core.close(); }
});


it.each([
  { name: "moves an existing navigation error within its owner", initial: [{ label: "Valid" }, { label: "Broken", status: "invalid" }], updated: [{ label: "Broken", status: "invalid" }, { label: "Valid" }], allowed: true },
  { name: "rejects an additional invalid navigation item", initial: [{ label: "Broken", status: "invalid" }], updated: [{ label: "Broken", status: "invalid" }, { label: "New", status: "invalid" }], allowed: false },
])("$name", async ({ initial, updated, allowed }) => {
  const core = createNodeCore();
  try {
    const prepared = await core.edit(structuralSource, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [{ region: "navigation", kind: "menu", items: initial }] }]);
    const source = { ...structuralSource, ...prepared.files };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "navigation repair" }));
    const edit = state.applyEdit([{ op: "set", widget: "toolbar", path: "layout[0].children[0]", key: "items", value: updated }]);
    if (allowed) expect(await edit).toBe("saved");
    else {
      await expect(edit).rejects.toThrow("schema-invalid");
      expect(state.files.value).toEqual(source);
    }
  } finally { core.close(); }
});

it("does not transfer an existing navigation error to a different owning menu", async () => {
  const core = createNodeCore();
  try {
    const prepared = await core.edit(structuralSource, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [{ region: "old-menu", kind: "menu", items: [{ label: "Broken", status: "invalid" }] }] }]);
    const source = { ...structuralSource, ...prepared.files };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "navigation repair" }));
    await expect(state.applyEdit([{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [
      { region: "old-menu", kind: "menu", items: [{ label: "Fixed" }] },
      { region: "new-menu", kind: "menu", items: [{ label: "Broken", status: "invalid" }] },
    ] }])).rejects.toThrow("schema-invalid");
    expect(state.files.value).toEqual(source);
  } finally { core.close(); }
});

it.each([
  { name: "remove an earlier root", value: [{ region: "broken", kind: "text", status: "invalid" }], allowed: true },
  { name: "reorder existing roots", value: [{ region: "broken", kind: "text", status: "invalid" }, { region: "valid", kind: "text" }], allowed: true },
  { name: "replace the erroneous root with a different invalid root", value: [{ region: "valid", kind: "text" }, { region: "new-broken", kind: "text", status: "invalid" }], allowed: false },
])("partial root identities: $name", async ({ value, allowed }) => {
  const core = createNodeCore();
  try {
    const source = {
      "starboard.yaml": structuralSource["starboard.yaml"] ?? "",
      [registry]: "widgets:\n  toolbar:\n    title: Toolbar\n    layout:\n      - {region: valid, kind: text}\n      - {region: broken, kind: text, status: invalid}\n",
    };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "partial root repair" }));
    expect(state.lint.value?.errors).toBe(2);
    const result = state.applyEdit([{ op: "set", widget: "toolbar", path: "", key: "layout", value }]);
    if (allowed) expect(await result).toBe("saved");
    else {
      await expect(result).rejects.toThrow("schema-invalid");
      expect(state.files.value).toEqual(source);
    }
  } finally { core.close(); }
});

it.each([{ malformed: "invalid" }, { malformed: null }, { malformed: ["invalid"] }])("removes a malformed array entry through validated authoring: $malformed", async ({ malformed }) => {
  const core = createNodeCore();
  try {
    const prepared = await core.edit(structuralSource, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [malformed, { region: "keep", kind: "text", label: "Keep" }] }]);
    const source = { ...structuralSource, ...prepared.files };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "malformed entry repair" }));
    expect(state.lint.value?.errors).toBeGreaterThan(0);
    expect(await state.applyEdit([{ op: "removeRegion", widget: "toolbar", path: "layout[0].children[0]" }])).toBe("saved");
    expect(state.lint.value?.errors).toBe(0);
    expect(state.files.value[registry]).toContain("label: Keep");
    expect(state.model.value?.widgets[0]?.layout[0]?.children).toHaveLength(1);
    expect(state.model.value?.widgets[0]?.layout[0]?.children[0]?.name).toBe("keep");
  } finally { core.close(); }
});

it("still refuses deleting a widget's only valid root through authoring", async () => {
  const core = createNodeCore();
  try {
    const prepared = await core.edit(structuralSource, [{ op: "set", widget: "toolbar", path: "layout[0]", key: "children", value: [] }]);
    const source = { ...structuralSource, ...prepared.files };
    const state = createState(core);
    await state.open(createMemoryHost(source, { name: "protected widget root" }));
    expect(state.lint.value?.errors).toBe(0);
    await expect(state.applyEdit([{ op: "removeRegion", widget: "toolbar", path: "layout[0]" }])).rejects.toBeInstanceOf(InvalidWidgetEdit);
    expect(state.files.value).toEqual(source);
  } finally { core.close(); }
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import assert from "node:assert/strict";
import test from "node:test";
import { encodePenpotOwnership, readPenpotSnapshot, ScenePlanError, STARBOARD_OWNERSHIP_KEY } from "@c65llc/starboard-penpot-plugin";

function marker(id, kind, identity, documentIdentity) {
  return encodePenpotOwnership(id, { kind, identity, documentIdentity });
}

function node(id, fields = {}) {
  const data = new Map();
  return {
    id, type: "board", name: id, x: 0, y: 0, width: 100, height: 200, hidden: false,
    fills: [], strokes: [], children: [], ...fields,
    getPluginData(key) { return data.get(key) ?? ""; },
    setPluginData(key, value) { data.set(key, value); },
  };
}

function owned(value, kind, identity, documentIdentity) {
  value.setPluginData(STARBOARD_OWNERSHIP_KEY, marker(value.id, kind, identity, documentIdentity));
  return value;
}

function fixture() {
  const region = owned(node("region"), "region", "region-key", "screen-key");
  const board = owned(node("board", { children: [region, node("designer", { type: "text", characters: "Notes" })] }), "board", "screen-key", "screen-key");
  const copy = node("copy");
  copy.setPluginData(STARBOARD_OWNERSHIP_KEY, board.getPluginData(STARBOARD_OWNERSHIP_KEY));
  const page = owned(node("page", { root: node("root", { children: [board, copy] }) }), "page", "page-key", null);
  const second = node("second", { root: node("root") });
  return { file: { id: "file", revn: 2, pages: [page, second] }, board, region, copy, page };
}

test("reads all pages and descendants without claiming designer copies or repeated page roots", () => {
  const { file } = fixture();
  file.pages[1].getPluginData = () => null;
  const snapshot = readPenpotSnapshot(file);
  assert.deepEqual(snapshot.nodes.map(({ id, parentId, kind, identity, documentIdentity }) => [id, parentId, kind, identity, documentIdentity]), [
    ["page", null, "page", "page-key", null],
    ["board", "page", "board", "screen-key", "screen-key"],
    ["copy", "page", "unmanaged", null, null],
    ["region", "board", "region", "region-key", "screen-key"],
    ["designer", "board", "unmanaged", null, null],
    ["second", null, "unmanaged", null, null],
  ]);
  assert.equal(readPenpotSnapshot(file).stamp, snapshot.stamp);
});

test("stamp changes for unsaved geometry, style, order, text, metadata and revision", () => {
  for (const change of [
    ({ board }) => { board.width = 101; },
    ({ board }) => { board.fills = [{ fillColor: "#ffffff", fillOpacity: 1 }]; },
    ({ board }) => { board.children.reverse(); },
    ({ board }) => { board.children[1].characters = "Changed"; },
    ({ board }) => { board.flex = { dir: "column", rowGap: 4 }; },
    ({ region }) => { region.setPluginData(STARBOARD_OWNERSHIP_KEY, marker(region.id, "region", "other", "screen-key")); },
    ({ file }) => { file.revn++; },
    ({ file }) => { file.id = "another"; },
    ({ page }) => { page.name = "Renamed"; },
  ]) {
    const state = fixture();
    const before = readPenpotSnapshot(state.file).stamp;
    change(state);
    assert.notEqual(readPenpotSnapshot(state.file).stamp, before);
  }
});

test("stamp detects each unsaved native child layout property without geometry or revision changes", () => {
  const original = { absolute: false, zIndex: 0, horizontalSizing: "fix", verticalSizing: "fix", alignSelf: "auto", horizontalMargin: 0, verticalMargin: 0, topMargin: 0, rightMargin: 0, bottomMargin: 0, leftMargin: 0, marginType: "simple", minWidth: null, maxWidth: null, minHeight: null, maxHeight: null };
  const changed = { absolute: true, zIndex: 1, horizontalSizing: "fill", verticalSizing: "auto", alignSelf: "center", horizontalMargin: 2, verticalMargin: 2, topMargin: 3, rightMargin: 3, bottomMargin: 3, leftMargin: 3, marginType: "multiple", minWidth: 20, maxWidth: 180, minHeight: 12, maxHeight: 300 };
  for (const [property, value] of Object.entries(changed)) {
    const state = fixture();
    state.region.layoutChild = { ...original };
    const before = readPenpotSnapshot(state.file).stamp;
    state.region.layoutChild[property] = value;
    assert.notEqual(readPenpotSnapshot(state.file).stamp, before, property);
  }
});

test("stamp detects each unsaved effect, text style and outline without geometry or revision changes", () => {
  const shadow = { style: "drop-shadow", offsetX: 0, offsetY: 2, blur: 4, spread: 0, hidden: false, color: { color: "#000000", opacity: 0.2 } };
  const original = { blendMode: "normal", shadows: [shadow], blur: { value: 2, hidden: false }, backgroundBlur: undefined, fontStyle: "normal", fontVariantId: "regular", lineHeight: "1.2", letterSpacing: "0", textTransform: null, textDecoration: null, direction: "ltr", align: "left", verticalAlign: "top", growType: "fixed", d: "M0 0L1 1" };
  const changed = { blendMode: "multiply", shadows: [{ ...shadow, blur: 8 }], blur: { value: 2, hidden: true }, backgroundBlur: { value: 4 }, fontStyle: "italic", fontVariantId: "bold", lineHeight: "1.5", letterSpacing: "1", textTransform: "uppercase", textDecoration: "underline", direction: "rtl", align: "center", verticalAlign: "bottom", growType: "auto-width", d: "M0 0L2 2" };
  assert.deepEqual(Object.keys(changed), Object.keys(original));
  for (const [property, value] of Object.entries(changed)) {
    const state = fixture();
    Object.assign(state.region, original);
    const before = readPenpotSnapshot(state.file).stamp;
    state.region[property] = value;
    assert.notEqual(readPenpotSnapshot(state.file).stamp, before, property);
  }
});

// styledText is a text whose characters each have a style, read as Penpot
// reads it: a property is "mixed" over characters that differ in it.
function styledText(styles, reads = []) {
  const over = (start, end) => Object.fromEntries(Object.keys(styles[0]).map(property => {
    const values = styles.slice(start, end).map(style => style[property]);
    return [property, values.every(value => JSON.stringify(value) === JSON.stringify(values[0])) ? values[0] : "mixed"];
  }));
  return { type: "text", characters: "x".repeat(styles.length), ...over(0, styles.length),
    getRange(start, end) { reads.push([start, end]); return over(start, end); } };
}

test("stamp detects a style change to part of a text that already mixes styles", () => {
  const plain = { fills: [{ fillColor: "#000000" }], fontId: "sans", fontWeight: "400" };
  const styles = Array.from({ length: 4096 }, (_, at) => (at < 7 ? { ...plain, fills: [{ fillColor: "#ff0000" }], fontWeight: "700" } : plain));
  const stamped = (values, reads) => {
    const state = fixture();
    Object.assign(state.board.children[1], styledText(values, reads));
    assert.equal(state.board.children[1].fills, "mixed");
    return readPenpotSnapshot(state.file).stamp;
  };
  const reads = [];
  const before = stamped(styles, reads);
  assert.ok(reads.length < 50, `${reads.length} ranges read for two styles`);
  assert.equal(stamped(styles), before);
  for (const change of [{ fills: [{ fillColor: "#00ff00" }] }, { fontWeight: "500" }, { fontId: "serif" }]) {
    assert.notEqual(stamped(styles.map((style, at) => (at === 2000 ? { ...style, ...change } : style))), before, Object.keys(change)[0]);
  }
});

test("refuses a text whose mixed styles cannot be read", () => {
  for (const text of [
    { characters: "Notes", fills: "mixed" },
    { characters: "", fills: "mixed", getRange: () => ({ fills: "mixed" }) },
    { characters: "Notes", fills: "mixed", getRange: () => ({ fills: "mixed" }) },
  ]) {
    const state = fixture();
    Object.assign(state.board.children[1], text);
    assert.throws(() => readPenpotSnapshot(state.file), /mixes styles that cannot be read/);
  }
});

test("refuses ambiguous ownership, missing file, duplicate shapes and incomplete inventory", () => {
  assert.throws(() => readPenpotSnapshot(null), ScenePlanError);
  assert.throws(() => readPenpotSnapshot({ id: "", revn: 0, pages: [] }), ScenePlanError);
  assert.throws(() => readPenpotSnapshot({ id: "file", revn: NaN, pages: [] }), ScenePlanError);
  for (const bad of ["{", "{}", "[]", "null", "123", '{"version":2}', marker("", "board", "screen-key", "screen-key"), marker("board", "bad", "screen-key", "screen-key"), marker("board", "board", "", "screen-key"), marker("board", "page", "page-key", "screen-key"), marker("board", "page", "page-key", null), marker("board", "region", "region-key", ""), marker("board", "region", "region-key", null), marker("board", "board", "screen-key", "other")]) {
    const { file, board } = fixture();
    board.setPluginData(STARBOARD_OWNERSHIP_KEY, bad);
    assert.throws(() => readPenpotSnapshot(file), ScenePlanError);
  }
  const duplicate = fixture();
  duplicate.board.children.push(duplicate.region);
  assert.throws(() => readPenpotSnapshot(duplicate.file), /repeated native ID/);
  const loop = fixture();
  loop.region.children.push(loop.board);
  assert.throws(() => readPenpotSnapshot(loop.file), /repeated native ID/);
  const broken = fixture();
  broken.page.root.children = undefined;
  assert.throws(() => readPenpotSnapshot(broken.file), /page root/);
});


test("stops bounded inventory before enqueueing excessive pages or children", () => {
  const oversized = Array(100_001).fill(node("unused"));
  assert.throws(() => readPenpotSnapshot({ id: "file", revn: 0, pages: oversized }), /100,000 nodes/);
  const root = fixture();
  root.page.root.children = oversized;
  assert.throws(() => readPenpotSnapshot(root.file), /100,000 nodes/);
  const nested = fixture();
  nested.board.children = oversized;
  assert.throws(() => readPenpotSnapshot(nested.file), /100,000 nodes/);
  const container = fixture();
  container.region.children = undefined;
  assert.throws(() => readPenpotSnapshot(container.file), /container has no readable child inventory/);
  const invalid = fixture();
  invalid.region.id = "";
  assert.throws(() => readPenpotSnapshot(invalid.file), /empty or repeated native ID/);
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import { planSceneInput, SceneInputError, ScenePlanError } from "@c65llc/starboard-penpot-plugin";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
function exported(project = "travel-app") {
  return JSON.parse(execFileSync(`${repository}/bin/starboard`, ["--dir", `${repository}/examples/${project}`, "export", "scene"], { encoding: "utf8" }));
}
function checkGeometry(region, node, parent, isParentVisible) {
  assert.deepEqual(node.rendererBounds, region.bounds);
  assert.ok(Math.abs(parent.x + node.bounds.x - region.bounds.x) < 1e-9);
  assert.ok(Math.abs(parent.y + node.bounds.y - region.bounds.y) < 1e-9);
  assert.equal(node.bounds.width, region.bounds.w);
  assert.equal(node.bounds.height, region.bounds.h);
  assert.equal(node.isVisible, isParentVisible && region.bounds.shown);
  const { children, item, layout, bounds, ...metadata } = region;
  assert.deepEqual(node.layout.intent, layout);
  assert.deepEqual(node.source, metadata);
  assert.equal(node.children.length, children.length);
  for (let index = 0; index < children.length; index++) checkGeometry(children[index], node.children[index], bounds, node.isVisible && !region.isCollapsed);
  if (item) checkGeometry(item, node.item, bounds, node.isVisible && !region.isCollapsed);
  else assert.equal(node.item, null);
}

test("plans every actual example scene with exact recoverable renderer bounds and metadata", () => {
  for (const project of readdirSync(`${repository}/examples`, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
    const scenes = exported(project.name);
    const plans = planSceneInput(JSON.stringify(scenes));
    assert.equal(plans.length, scenes.length);
    for (let index = 0; index < scenes.length; index++) {
      const { regions, ...source } = scenes[index];
      assert.deepEqual(plans[index].source, source);
      assert.equal(plans[index].regions.length, regions.length);
      for (let child = 0; child < regions.length; child++) checkGeometry(regions[child], plans[index].regions[child], source.root, source.root.shown);
    }
  }
});

test("maps flex and grid intent, caption insets, explicit placement and token provenance", () => {
  const scene = exported()[0];
  const first = scene.regions[0];
  const leaf = JSON.parse(JSON.stringify(first.children[0]));
  first.children = [leaf];
  first.layout.mode = "horizontal";
  first.layout.wrap = true;
  first.layout.clip = true;
  first.layout.gap = 13;
  first.layout.insets = { top: 23, right: 7, bottom: 9, left: 11 };
  first.layout.width = { mode: "fraction", value: 0.5 };
  first.bindings = { fill: { direct: true, sources: ["accent"] }, stroke: { direct: false, sources: ["accent", "border"] } };
  leaf.position = { x: 3, y: 4, width: 50 };
  leaf.widget = "shared-card";
  const [plan] = planSceneInput(JSON.stringify(scene));
  assert.equal(plan.regions[0].layout.kind, "flex");
  assert.equal(plan.regions[0].layout.direction, "row");
  assert.deepEqual(plan.regions[0].layout.padding, first.layout.insets);
  assert.deepEqual(plan.regions[0].layout.intent, first.layout);
  assert.deepEqual(plan.regions[0].source.bindings, first.bindings);
  assert.equal(plan.regions[0].children[0].isAbsolute, true);
  assert.equal(plan.regions[0].children[0].source.widget, "shared-card");
  delete leaf.position;
  for (const [mode, direction, kind] of [["vertical", "column", "flex"], ["grid", null, "grid"], ["none", null, "none"]]) {
    first.layout.mode = mode;
    first.layout.columns = 3;
    const node = planSceneInput(JSON.stringify(scene))[0].regions[0];
    assert.equal(node.layout.kind, kind);
    assert.equal(node.layout.direction, direction);
    assert.equal(node.layout.columns, mode === "grid" ? 3 : 0);
    assert.equal(node.children[0].isAbsolute, mode === "none");
  }
  first.layout.mode = "grid";
  first.layout.columns = 0;
  assert.equal(planSceneInput(JSON.stringify(scene))[0].regions[0].layout.columns, 2);
});

test("preserves hidden and collapsed trees and templates instead of discarding their identities", () => {
  const scene = exported()[0];
  const parent = scene.regions[0];
  parent.item = JSON.parse(JSON.stringify(parent.children[0]));
  parent.isCollapsed = true;
  const collapsed = planSceneInput(JSON.stringify(scene))[0].regions[0];
  assert.equal(collapsed.isVisible, true);
  assert.equal(collapsed.children[0].isVisible, false);
  assert.equal(collapsed.item.isVisible, false);
  assert.notEqual(collapsed.item.identity, collapsed.children[0].identity);
  parent.isCollapsed = false;
  parent.bounds.shown = false;
  const hidden = planSceneInput(JSON.stringify(scene))[0].regions[0];
  assert.equal(hidden.isVisible, false);
  assert.equal(hidden.children[0].isVisible, false);
  parent.layout.mode = "none";
  delete parent.layout.insets;
  assert.equal(planSceneInput(JSON.stringify(scene))[0].regions[0].layout.padding, null);
});

test("keeps identities stable under sibling insertion and distinguishes screen variants and widgets", () => {
  const scene = exported()[0];
  const first = planSceneInput(JSON.stringify(scene))[0];
  const sibling = JSON.parse(JSON.stringify(scene.regions[0]));
  sibling.name = "new-sibling";
  scene.regions.unshift(sibling);
  const inserted = planSceneInput(JSON.stringify(scene))[0];
  assert.equal(inserted.identity, first.identity);
  assert.equal(inserted.regions[1].identity, first.regions[0].identity);
  assert.equal(inserted.regions[1].children[0].identity, first.regions[0].children[0].identity);
  const variant = { ...scene, formFactor: scene.formFactor + "-wide" };
  const widget = { ...scene, screen: "", formFactor: "", widget: "shared-card" };
  const plans = planSceneInput(JSON.stringify([scene, variant, widget]));
  assert.equal(new Set(plans.map(plan => plan.identity)).size, 3);
  plans[0].regions[0].source.paint.fill = "consumer-edit";
  assert.notEqual(planSceneInput(JSON.stringify(scene))[0].regions[0].source.paint.fill, "consumer-edit");
});

test("refuses ambiguous region identities and unresolved layout insets before returning a plan", () => {
  const scene = exported()[0];
  scene.regions.push(JSON.parse(JSON.stringify(scene.regions[0])));
  assert.throws(() => planSceneInput(JSON.stringify(scene)), error => error instanceof ScenePlanError && /Rename.*export/.test(error.message));
  scene.regions.pop();
  delete scene.regions[0].layout.insets;
  assert.throws(() => planSceneInput(JSON.stringify(scene)), error => error instanceof ScenePlanError && /insets.*export/i.test(error.message));
  assert.throws(() => planSceneInput("{broken"), error => error instanceof SceneInputError && error.cause instanceof SyntaxError);
});

test("refuses finite coordinates whose relative differences overflow", () => {
  const scene = exported()[0];
  for (const axis of ["x", "y"]) {
    const value = JSON.parse(JSON.stringify(scene));
    value.root[axis] = -1e308;
    value.regions[0].bounds[axis] = 1e308;
    assert.throws(() => planSceneInput(JSON.stringify(value)), error => error instanceof ScenePlanError && /coordinates.*range.*export/i.test(error.message));
  }
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import { planSceneInput, planReconciliation, ScenePlanError } from "@c65llc/starboard-penpot-plugin";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
function scenes() {
  return JSON.parse(execFileSync(`${repository}/bin/starboard`, ["--dir", `${repository}/examples/travel-app`, "export", "scene"], { encoding: "utf8" }));
}
function observed(plan) {
  const native = new Map();
  return plan.upserts.map(({ target }, index) => {
    const id = `native:${index}`;
    const node = {
      id, parentId: target.parentIdentity === null ? null : native.get(target.parentIdentity),
      kind: target.kind, identity: target.identity, documentIdentity: target.documentIdentity,
    };
    native.set(target.identity, id);
    return node;
  });
}

test("creates pages once, then screen and widget boards and named regions in parent-first order", () => {
  const source = scenes();
  const plans = planSceneInput(JSON.stringify(source));
  const result = planReconciliation(plans, []);
  const created = new Set();
  for (const { action, target, nativeId } of result.upserts) {
    assert.equal(action, "create");
    assert.equal(nativeId, null);
    assert.ok(target.parentIdentity === null || created.has(target.parentIdentity));
    assert.ok(!created.has(target.identity));
    created.add(target.identity);
  }
  assert.equal(result.upserts.filter((step) => step.target.kind === "page").length,
    new Set(plans.map((plan) => plan.source.widget ? "library" : `area:${plan.source.area || "Screens"}`)).size);
  assert.equal(result.upserts.filter((step) => step.target.kind === "board" || step.target.kind === "component").length, plans.length);
  assert.deepEqual(result.removals, []);
  assert.deepEqual(result.retained, []);
});

test("redraw matches by plugin identity, preserves stable IDs and keeps a designer's extra layer", () => {
  const source = scenes()[0];
  const plans = planSceneInput(JSON.stringify(source));
  const initial = planReconciliation(plans, []);
  const snapshot = observed(initial);
  const first = initial.upserts.find((step) => step.target.kind === "region");
  const region = snapshot.find((node) => node.identity === first.target.identity);
  snapshot.push({ id: "designer", parentId: region.id, kind: "unmanaged", identity: null, documentIdentity: null });
  const original = JSON.parse(JSON.stringify(snapshot));

  const changed = JSON.parse(JSON.stringify(source));
  changed.regions[0].bounds.w += 8;
  const updatedPlans = planSceneInput(JSON.stringify(changed));
  const redraw = planReconciliation(updatedPlans, snapshot);
  for (const update of redraw.upserts) {
    assert.equal(update.action, "update");
    assert.equal(update.nativeId, snapshot.find((node) => node.identity === update.target.identity)?.id);
  }
  assert.equal(redraw.upserts.find((step) => step.target.identity === first.target.identity).target.region.bounds.width, first.target.region.bounds.width + 8);
  assert.deepEqual(redraw.removals, []);
  assert.deepEqual(redraw.retained, []);
  assert.deepEqual(snapshot, original);
});

test("removes only stale owned nodes, child-first, and retains ancestors of a designer layer", () => {
  const source = scenes()[0];
  const plans = planSceneInput(JSON.stringify(source));
  const initial = planReconciliation(plans, []);
  const snapshot = observed(initial);
  const first = snapshot.find((node) => node.kind === "region");
  assert.ok(first);
  snapshot.push({ id: "designer", parentId: first.id, kind: "unmanaged", identity: null, documentIdentity: null });
  snapshot.push({ id: "other-doc", parentId: snapshot.find((node) => node.kind === "page").id, kind: "board", identity: "other-source", documentIdentity: "other-source" });
  const reduced = JSON.parse(JSON.stringify(source));
  reduced.regions = [];
  const redraw = planReconciliation(planSceneInput(JSON.stringify(reduced)), snapshot);
  assert.ok(redraw.retained.some((node) => node.nativeId === first.id));
  assert.ok(!redraw.removals.some((node) => ["designer", first.id, "other-doc"].includes(node.nativeId)));
  const indices = new Map(redraw.removals.map((node, index) => [node.nativeId, index]));
  for (const node of snapshot) {
    if (indices.has(node.id) && indices.has(node.parentId)) assert.ok(indices.get(node.id) < indices.get(node.parentId));
  }
});

test("moving a managed screen to another area keeps its board and designer layer", () => {
  const source = scenes()[0];
  const plans = planSceneInput(JSON.stringify(source));
  const initial = planReconciliation(plans, []);
  const snapshot = observed(initial);
  const root = snapshot.find((node) => node.kind === "board");
  snapshot.push({ id: "designer", parentId: root.id, kind: "unmanaged", identity: null, documentIdentity: null });
  const moved = JSON.parse(JSON.stringify(source));
  moved.area = "New area";
  const redraw = planReconciliation(planSceneInput(JSON.stringify(moved)), snapshot);
  const target = redraw.upserts.find((step) => step.target.kind === "board");
  assert.equal(target.nativeId, root.id);
  assert.equal(target.action, "update");
  assert.equal(redraw.upserts.find((step) => step.target.identity === target.target.parentIdentity).action, "create");
  assert.deepEqual(redraw.removals, []);
});

test("plans widget references as instances of a separate library component", () => {
  const source = scenes()[0];
  const region = source.regions[0];
  const definition = { ...JSON.parse(JSON.stringify(source)), screen: "", formFactor: "", widget: "example-widget" };
  region.widget = "example-widget";
  region.children = [];
  region.item = null;
  const plans = planSceneInput(JSON.stringify([definition, source]));
  const instance = planReconciliation(plans, []).upserts.find((step) => step.target.kind === "instance");
  assert.ok(instance);
  assert.equal(instance.target.region.source.widget, "example-widget");
  assert.equal(instance.target.name, region.name);
  const result = planReconciliation([...plans].reverse(), []);
  const component = result.upserts.find((step) => step.target.kind === "component");
  assert.ok(component);
  assert.equal(component.target.name, "example-widget");
  assert.ok(result.upserts.indexOf(component) < result.upserts.findIndex(step => step.target.kind === "instance"), "widget components must precede their instances even when the screen arrives first");
  assert.equal(result.upserts.find((step) => step.target.identity === component.target.parentIdentity).target.name, "Widgets");
  assert.ok(!result.upserts.some((step) => step.target.parentIdentity === instance.target.identity));
});

test("refuses duplicate or incompatible ownership, missing parents, cycles and destructive kind changes", () => {
  const plans = planSceneInput(JSON.stringify(scenes()[0]));
  const initial = planReconciliation(plans, []);
  const snapshot = observed(initial);
  const first = snapshot[0];
  const region = snapshot.find((node) => node.kind === "region");
  const root = snapshot.find((node) => node.kind === "board");
  const refuses = (values) => assert.throws(() => planReconciliation(plans, values), ScenePlanError);
  refuses([...snapshot, first]);
  refuses([...snapshot, { ...first, id: "another" }]);
  refuses(snapshot.map((node) => node === region ? { ...node, parentId: "missing" } : node));
  refuses(snapshot.map((node) => node === first ? { ...node, parentId: region.id } : node));
  refuses(snapshot.map((node) => node === region ? { ...node, kind: "instance" } : node));
  refuses(snapshot.map((node) => node === region ? { ...node, documentIdentity: "wrong-document" } : node));
  refuses(snapshot.map((node) => node === first ? { ...node, id: "" } : node));
  refuses(snapshot.map((node) => node === first ? { ...node, documentIdentity: "wrong" } : node));
  refuses(snapshot.map((node) => node === root ? { ...node, documentIdentity: "wrong-root" } : node));
  refuses(snapshot.map((node) => node === region ? { ...node, identity: null } : node));
  refuses(snapshot.map((node) => node === region ? { ...node, documentIdentity: null } : node));
  refuses(Array.from({ length: 100_001 }, () => first));
  refuses([...snapshot, { id: "bad", parentId: null, kind: "unmanaged", identity: "not-owned", documentIdentity: null }]);
  assert.throws(() => planReconciliation([...plans, ...plans], []), ScenePlanError);
});


test("orders nested selected widget definitions before their dependents and refuses cycles", () => {
  const source = scenes()[0];
  const first = { ...JSON.parse(JSON.stringify(source)), screen: "", formFactor: "", widget: "first-widget" };
  const second = { ...JSON.parse(JSON.stringify(source)), screen: "", formFactor: "", widget: "second-widget" };
  first.regions[0].widget = "second-widget";
  first.regions[0].children = [];
  first.regions[0].item = null;
  const plans = planSceneInput(JSON.stringify([first, second]));
  const targets = planReconciliation(plans, []).upserts.map(step => step.target);
  const names = targets.filter(target => target.kind === "component").map(target => target.name);
  assert.deepEqual(names, ["second-widget", "first-widget"]);
  second.regions[0].widget = "first-widget";
  second.regions[0].children = [];
  second.regions[0].item = null;
  assert.throws(() => planReconciliation(planSceneInput(JSON.stringify([first, second])), []), /widget dependency cycle/i);
});

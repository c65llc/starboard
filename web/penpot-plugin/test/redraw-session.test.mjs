// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";
import { RedrawSession, RedrawApplyError, ScenePlanError, planSceneInput, planReconciliation } from "@c65llc/starboard-penpot-plugin";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
const scene = () => JSON.parse(execFileSync(`${repository}/bin/starboard`, ["--dir", `${repository}/examples/travel-app`, "export", "scene"], { encoding: "utf8" }))[0];
const input = () => JSON.stringify(scene());
function inventory(text) {
  const plan = planReconciliation(planSceneInput(text), []);
  const ids = new Map();
  return plan.upserts.map(({target}, index) => {
    const id = `native:${index}`;
    const item = { id, parentId: target.parentIdentity === null ? null : ids.get(target.parentIdentity), kind: target.kind, identity: target.identity, documentIdentity: target.documentIdentity };
    ids.set(target.identity, id);
    return item;
  });
}
function host(nodes = []) {
  const calls = [];
  const state = { stamp: "revision-1", nodes: JSON.parse(JSON.stringify(nodes)) };
  return { state, calls, port: {
    async snapshot() { return JSON.parse(JSON.stringify(state)); },
    async create(target, parentId) { const id = `new:${calls.length}`; calls.push({ action: "create", target, parentId, id }); return id; },
    async update(id, target, parentId) { calls.push({ action: "update", target, parentId, id }); },
    async remove(id) { calls.push({ action: "remove", id }); },
  }};
}
function controlled() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test("preview is write-free and applying the exact review resolves native parents in order", async () => {
  const fake = host();
  const session = new RedrawSession(fake.port);
  const review = await session.preview(input());
  assert.deepEqual(fake.calls, []);
  const original = JSON.parse(JSON.stringify(review.plan));
  review.plan.upserts[0].target.name = "tampered";
  review.plan.upserts.splice(1);
  const completed = await session.apply(review.id, false);
  assert.equal(completed.length, original.upserts.length);
  const ids = new Map();
  for (const [index, operation] of fake.calls.entries()) {
    const target = original.upserts[index].target;
    assert.deepEqual(operation.target, target);
    assert.equal(operation.parentId, target.parentIdentity === null ? null : ids.get(target.parentIdentity));
    ids.set(target.identity, operation.id);
    assert.deepEqual(completed[index], { action: "create", identity: target.identity, nativeId: operation.id });
  }
  await assert.rejects(session.apply(review.id, true), ScenePlanError);
});

test("redraw requires explicit removal approval and retains a designer's descendant", async () => {
  const source = scene();
  const original = JSON.stringify(source);
  const nodes = inventory(original);
  const board = nodes.find(node => node.kind === "board");
  nodes.push({ id: "designer", parentId: board.id, kind: "unmanaged", identity: null, documentIdentity: null });
  source.regions = [];
  const fake = host(nodes);
  const session = new RedrawSession(fake.port);
  const review = await session.preview(JSON.stringify(source));
  assert.ok(review.plan.removals.length > 0);
  await assert.rejects(session.apply(review.id, false), /approve.*removal/i);
  assert.deepEqual(fake.calls, []);
  const completed = await session.apply(review.id, true);
  assert.deepEqual(fake.calls.filter(call => call.action === "remove").map(call => call.id), review.plan.removals.map(item => item.nativeId));
  assert.ok(!fake.calls.some(call => call.id === "designer"));
  assert.ok(completed.some(item => item.action === "update" && item.nativeId === board.id));
});

test("rejects stale inventory and content snapshots before writes; order alone is immaterial", async () => {
  const text = input();
  for (const change of [state => { state.stamp = "revision-2"; }, state => {
    const board = state.nodes.find(node => node.kind === "board");
    state.nodes.push({ id: "new-designer", parentId: board.id, kind: "unmanaged", identity: null, documentIdentity: null });
  }]) {
    const fake = host(inventory(text));
    const session = new RedrawSession(fake.port);
    const review = await session.preview(text);
    change(fake.state);
    await assert.rejects(session.apply(review.id, true), /file changed|snapshot changed/i);
    assert.deepEqual(fake.calls, []);
  }
  const fake = host(inventory(text));
  const session = new RedrawSession(fake.port);
  const review = await session.preview(text);
  fake.state.nodes.reverse();
  await session.apply(review.id, false);
  assert.ok(fake.calls.every(call => call.action === "update"));
});

test("new previews and explicit discard invalidate previous reviews; apply is exclusive", async () => {
  const fake = host();
  const first = controlled();
  fake.port.snapshot = () => first.promise;
  const session = new RedrawSession(fake.port);
  const older = session.preview(input());
  fake.port.snapshot = async () => JSON.parse(JSON.stringify(fake.state));
  const latest = await session.preview(input());
  first.resolve(fake.state);
  await assert.rejects(older, /superseded/i);
  session.discard();
  await assert.rejects(session.apply(latest.id, true), ScenePlanError);
  const review = await session.preview(input());
  const pending = controlled();
  fake.port.snapshot = () => pending.promise;
  const applying = session.apply(review.id, true);
  await assert.rejects(session.apply(review.id, true), /already applying/i);
  await assert.rejects(session.preview(input()), /already applying/i);
  assert.throws(() => session.discard(), /already applying/i);
  pending.resolve(fake.state);
  await applying;
});

test("reports actual completed operations and original cause after a partial native failure", async () => {
  const fake = host();
  const session = new RedrawSession(fake.port);
  const review = await session.preview(input());
  const create = fake.port.create;
  const cause = new Error("native authority refused a write");
  fake.port.create = async (...args) => { if (fake.calls.length === 1) throw cause; return create(...args); };
  await assert.rejects(session.apply(review.id, true), error => {
    assert.ok(error instanceof RedrawApplyError);
    assert.equal(error.cause, cause);
    assert.deepEqual(error.completed, [{ action: "create", identity: review.plan.upserts[0].target.identity, nativeId: fake.calls[0].id }]);
    return true;
  });
  await assert.rejects(session.apply(review.id, true), ScenePlanError);
});

test("rejects missing snapshot identity and invalid native create IDs", async () => {
  const fake = host();
  const session = new RedrawSession(fake.port);
  fake.state.stamp = "";
  await assert.rejects(session.preview(input()), /snapshot stamp/i);
  fake.state.stamp = "revision-1";
  const review = await session.preview(input());
  fake.port.create = async () => "";
  await assert.rejects(session.apply(review.id, true), error => error instanceof RedrawApplyError && /invalid native identity/i.test(error.cause.message));
  const other = host([{ id: "designer", parentId: null, kind: "unmanaged", identity: null, documentIdentity: null }]);
  const second = new RedrawSession(other.port);
  const next = await second.preview(input());
  other.port.create = async () => "designer";
  await assert.rejects(second.apply(next.id, true), RedrawApplyError);
});


test("reports snapshot authority failures before writes and native removal failures with the completed updates", async () => {
  const fake = host();
  const session = new RedrawSession(fake.port);
  const cause = new Error("read permission was revoked");
  fake.port.snapshot = async () => { throw cause; };
  await assert.rejects(session.preview(input()), error => error instanceof ScenePlanError && error.cause === cause);
  assert.deepEqual(fake.calls, []);
  const source = scene();
  const nodes = inventory(JSON.stringify(source));
  source.regions = [];
  const removal = host(nodes);
  const next = new RedrawSession(removal.port);
  const review = await next.preview(JSON.stringify(source));
  assert.ok(review.plan.removals.length > 0);
  removal.port.remove = async () => { throw cause; };
  await assert.rejects(next.apply(review.id, true), error => error instanceof RedrawApplyError && error.cause === cause && error.completed.length === review.plan.upserts.length && error.completed.every(operation => operation.action === "update"));
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import { dryRuns } from "../../src/screens/dryrun.ts";

/** A core whose answers are held until the test lets them go. */
function held() {
  const open: { op: string; finish(err?: Error): void }[] = [];
  const run = (op: string) =>
    new Promise<void>((resolve, reject) => {
      open.push({ op, finish: (err) => (err ? reject(err) : resolve()) });
    });
  return { open, run };
}

describe("dryRuns", () => {
  it("settles a question evicted by a newer one as superseded, so a drop awaiting it does not hang", async () => {
    const core = held();
    const d = dryRuns(core.run, () => {});
    const a = d.check("a", "A");
    const b = d.check("b", "B"); // waits behind A
    const c = d.check("c", "C"); // evicts B
    await expect(b).resolves.toEqual({ state: "superseded" });
    expect(d.verdict("b")).toBeUndefined();
    core.open[0]?.finish();
    await expect(a).resolves.toEqual({ state: "ok" });
    await Promise.resolve();
    expect(core.open.map((o) => o.op)).toEqual(["A", "C"]);
    core.open[1]?.finish(new Error("op 1 (insertRegion): invalid edit: no"));
    await expect(c).resolves.toEqual({ state: "refused", message: "no" });
  });

  it("asks a place again after it was evicted", async () => {
    const core = held();
    const d = dryRuns(core.run, () => {});
    void d.check("a", "A");
    const b = d.check("b", "B");
    void d.check("c", "C");
    await b;
    core.open[0]?.finish();
    const again = d.check("b", "B");
    await Promise.resolve();
    await Promise.resolve();
    core.open[1]?.finish(); // C
    await Promise.resolve();
    await Promise.resolve();
    core.open[2]?.finish(); // B again
    await expect(again).resolves.toEqual({ state: "ok" });
  });

  it("an answer that arrives after a reset settles as superseded, and is not recorded", async () => {
    const core = held();
    const d = dryRuns(core.run, () => {});
    const a = d.check("a", "A"); // in flight
    d.reset();
    core.open[0]?.finish();
    await expect(a).resolves.toEqual({ state: "superseded" });
    expect(d.verdict("a")).toBeUndefined();
  });

  it("reset settles the waiting question as superseded and drops answers", async () => {
    const core = held();
    const d = dryRuns(core.run, () => {});
    const a = d.check("a", "A");
    const b = d.check("b", "B");
    d.reset();
    await expect(b).resolves.toEqual({ state: "superseded" });
    core.open[0]?.finish();
    await a; // the one in flight still answers
    expect(d.verdict("a")).toBeUndefined();
  });

  it("keeps insert and move answers apart by key", async () => {
    const core = held();
    const d = dryRuns(core.run, () => {});
    const m = d.check("move|x|0", "M");
    core.open[0]?.finish();
    await m;
    void d.check("insert|x|0", "I");
    expect(d.verdict("insert|x|0")).toEqual({ state: "pending" });
    expect(d.verdict("move|x|0")).toEqual({ state: "ok" });
  });
});

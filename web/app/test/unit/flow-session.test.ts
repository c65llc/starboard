// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { EditOp, Flow } from "@c65llc/starboard-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

const PATH = "docs/flows/flows/plan.md";
const HEAD = "---\nid: plan\n---\n";

vi.mock("../../src/core.ts", () => ({ getCore: () => ({}) }));
vi.mock("../../src/screens/editor.ts", () => ({ words: (outcome: string) => outcome }));
vi.mock("../../src/screens/history.ts", () => ({ recorded: (_: string, start: (onChange: () => void) => Promise<unknown>) => start(() => undefined) }));
vi.mock("../../src/store.ts", async () => {
  const { signal } = await import("@preact/signals");
  return { app: { files: signal({}), model: signal(null), reads: signal(1), applyEdit: vi.fn() } };
});
import { FlowSession } from "../../src/flows/session.ts";
import type { StepText } from "../../src/flows/steps.ts";
import { app } from "../../src/store.ts";

const step = (text: string): StepText => ({ text, branches: [], code: "" });
const flowOf = (steps: StepText[], title = "Plan") => ({ id: "plan", file: PATH, title, status: "", entry: "", description: "", path: { places: [] }, steps }) as unknown as Flow;
const put = (body: string) => { app.files.value = { [PATH]: HEAD + body }; };
const model = (steps: StepText[], title?: string) => { app.model.value = { flows: [flowOf(steps, title)] } as unknown as typeof app.model.value; };

/** The saves asked for, in order: the test says when each lands in the files, and when it is done. */
let saves: { ops: EditOp[]; done(): Promise<void>; refuse(): Promise<void> }[];
const settled = () => new Promise<void>((r) => setTimeout(r, 0));
const sent = () => saves.map((s) => s.ops);

let session: FlowSession;
beforeEach(() => {
  saves = [];
  vi.mocked(app.applyEdit).mockReset().mockImplementation((ops) => {
    const { promise, resolve, reject } = Promise.withResolvers<"saved">();
    saves.push({ ops, done: () => { resolve("saved"); return settled(); }, refuse: () => { reject(new Error("line 1 cannot be read")); return settled(); } });
    return promise;
  });
  put("");
  model([]);
  session = new FlowSession("plan", PATH);
  session.sync(app.files.value[PATH], app.reads.value);
});

describe("a change made as an earlier one is saved", () => {
  // The page follows the file only once it has drawn, so a change can come between.
  it("sends the steps, not the text from before the earlier save, when the page has yet to follow the file", async () => {
    session.change({ steps: [step("one")] });
    put("1. one\n");
    session.change({ steps: [step("one"), step("two")] });
    model([step("one")]);
    await saves[0]?.done();
    session.change({ steps: [step("one"), step("two"), step("three")] });
    expect(sent()).toEqual([
      [{ op: "setFlowSteps", flow: "plan", value: [step("one")] }],
      [{ op: "setFlowSteps", flow: "plan", value: [step("one"), step("two")] }],
      [{ op: "setFlowSteps", flow: "plan", value: [step("one"), step("two"), step("three")] }],
    ]);
  });

  it("sends a step's removal while the step is still being saved", async () => {
    session.change({ steps: [step("one")] });
    session.change({ steps: [] });
    expect(sent()[1]).toEqual([{ op: "setFlowSteps", flow: "plan", value: [] }]);
    model([step("one")]);
    await saves[0]?.done();
    expect(session.sections.value).toEqual({ steps: [] });
    model([]);
    await saves[1]?.done();
    expect(session.sections.value).toEqual({});
  });

  it("sends a field put back while its new value is still being saved", () => {
    session.setMeta("title", "Trip", "now");
    session.setMeta("title", "Plan", "now");
    expect(sent()[1]).toEqual([{ op: "setFlowMeta", flow: "plan", key: "title", value: "Plan" }]);
  });

  it("sends text put back while its change is still being saved, and keeps showing it", async () => {
    session.edited("typed\n");
    void session.save();
    session.edited("");
    put("typed\n");
    session.sync(app.files.value[PATH], app.reads.value);
    expect(session.body.value).toBe("");
    await saves[0]?.done();
    void session.save();
    expect(sent()[1]).toEqual([{ op: "writeFlowBody", flow: "plan", value: "" }]);
  });

  it("keeps the later text while an earlier one lands, then shows it as core wrote it", async () => {
    session.edited("a");
    void session.save();
    session.edited("ab");
    void session.save();
    put("a\n");
    session.sync(app.files.value[PATH], app.reads.value);
    expect(session.body.value).toBe("ab");
    await saves[0]?.done();
    expect(session.body.value).toBe("ab");
    put("ab\n");
    await saves[1]?.done();
    expect(session.body.value).toBe("ab\n");
    expect(session.dirty.value).toBe(false);
  });

  it("holds the saved text, not the one before it, when a later save changes nothing", async () => {
    session.change({ steps: [step("one")] });
    session.change({ steps: [step("one")] });
    put("1. one\n");
    session.sync(app.files.value[PATH], app.reads.value);
    model([step("one")]);
    await saves[0]?.done();
    await saves[1]?.done();
    expect(session.body.value).toBe("1. one\n");
    expect(session.dirty.value).toBe(false);
  });

  it("takes the text as core wrote it when it is saved twice", async () => {
    session.edited("a");
    void session.save();
    session.edited("a ");
    void session.save();
    put("a\n");
    session.sync(app.files.value[PATH], app.reads.value);
    await saves[0]?.done();
    await saves[1]?.done();
    expect(session.body.value).toBe("a\n");
    expect(session.dirty.value).toBe(false);
  });

  it("keeps a refused text as a draft when another change is saved behind it", async () => {
    session.edited("typed\n");
    void session.save();
    session.setMeta("title", "Trip", "now");
    await saves[0]?.refuse();
    model([], "Trip");
    await saves[1]?.done();
    expect(session.body.value).toBe("typed\n");
    expect(session.isTextDirty()).toBe(true);
  });

  it("keeps a section's change when only the text was sent, and saves it next", async () => {
    vi.useFakeTimers();
    try {
      session.edited("typed\n");
      session.change({ steps: [step("one")] });
      expect(sent()).toEqual([[{ op: "writeFlowBody", flow: "plan", value: "typed\n" }]]);
      put("typed\n");
      const done = saves[0]?.done();
      await vi.advanceTimersByTimeAsync(2000);
      await done;
      expect(sent()[1]).toEqual([{ op: "setFlowSteps", flow: "plan", value: [step("one")] }]);
    } finally {
      vi.useRealTimers();
    }
  });
});

it("tries a refused text again", async () => {
  session.edited("typed\n");
  void session.save();
  await saves[0]?.refuse();
  expect(session.dirty.value).toBe(true);
  void session.save();
  expect(sent()[1]).toEqual([{ op: "writeFlowBody", flow: "plan", value: "typed\n" }]);
});

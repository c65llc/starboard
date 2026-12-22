// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Flow, Model } from "@c65llc/starboard-core";

import { StepBuilder } from "../../src/components/StepBuilder.tsx";
import { forgetDrafts } from "../../src/drafts.ts";
import { syntax } from "./ref-pattern.ts";
import { builtBody, drawMissing, isFlowchart, isUnwritten, undrawn } from "../../src/flows/step-builder.ts";

describe("a flow's body made from steps", () => {
  it("draws the path and numbers the steps, naming where each leads", () => {
    expect(
      builtBody([
        { screen: "plants.list", region: "add", action: "" },
        { screen: "plants.add", region: "name", action: "type its name." },
        { screen: "plants.add", region: "", action: "" },
      ]),
    ).toBe(`
\`\`\`mermaid
flowchart TD
  s1["@plants.list"] -->|"@plants.list#add"| s2["@plants.add"]
\`\`\`

## Steps

1. Choose @plants.list#add, which opens @plants.add.
2. Type its name (@plants.add#name).
3. Look at @plants.add.
`);
  });

  it("draws one screen alone, and a move made twice once", () => {
    expect(builtBody([{ screen: "a.b", region: "", action: "" }])).toContain('flowchart TD\n  s1["@a.b"]\n');
    const there = { screen: "a.b", region: "go", action: "" };
    const back = { screen: "c.d", region: "back", action: "" };
    expect(builtBody([there, back, there, back]).match(/-->/g)).toHaveLength(2);
  });

  it("is offered only while nothing is written", () => {
    expect(["", "\n## Steps\n", "\n\n## Steps"].map(isUnwritten)).toEqual([true, true, true]);
    expect(["Why this matters", "## Steps\n\n1. Open @a.b."].map(isUnwritten)).toEqual([false, false]);
  });
});

describe("steps the diagram does not show", () => {
  const source = 'flowchart TD\n  s1["@plants.list"] -->|"@plants.list#add"| s2["@plants.add"]';
  const body = `\n\`\`\`mermaid\n${source}\n\`\`\`\n\n## Steps\n`;

  it("finds none when every screen is drawn", () => {
    expect(undrawn([{ text: "Choose @plants.list#add, which opens @plants.add." }], source, syntax)).toEqual([]);
  });

  it("finds each missing screen once, with the screen before it", () => {
    expect(undrawn([{ text: "On @plants.add." }, { text: "Then @plants.detail." }, { text: "Again @plants.detail, which opens @plants.water." }], source, syntax)).toEqual([
      { screen: "plants.detail", from: "plants.add" },
      { screen: "plants.water", from: "plants.detail" },
    ]);
  });

  it("adds them to the end of the diagram, linked from the nodes already there", () => {
    expect(drawMissing(body, [{ screen: "plants.detail", from: "plants.add" }, { screen: "plants.water", from: "plants.detail" }], syntax)).toBe(
      `\n\`\`\`mermaid\n${source}\n  s2 --> s3["@plants.detail"]\n  s3 --> s4["@plants.water"]\n\`\`\`\n\n## Steps\n`,
    );
  });

  it("draws a screen no step leads to on its own, and leaves a body with no diagram", () => {
    expect(drawMissing(body, [{ screen: "plants.other", from: undefined }], syntax)).toContain('\n  s3["@plants.other"]\n```');
    expect(drawMissing("No diagram", [{ screen: "a.b", from: undefined }], syntax)).toBe("No diagram");
  });

  it.each([
    ['home["Home (@plants.list)"]', "home"],
    ["home[@plants.list]", "home"],
    ['a-->|"b[@plants.list]"|plant-list[("@plants.list")]', "plant-list"],
    ['%% old["@plants.list"]\n  now(["See @plants.list"])', "now"],
  ])("finds the node a screen is on, whatever its label holds: %s", (source, id) => {
    const body = `\`\`\`mermaid\nflowchart TD\n  ${source}\n\`\`\`\n`;
    expect(drawMissing(body, [{ screen: "plants.detail", from: "plants.list" }], syntax)).toContain(`\n  ${id} --> s1["@plants.detail"]\n`);
  });

  it("adds nodes to flowcharts only, whatever comes before the word", () => {
    const body = "```mermaid\nsequenceDiagram\n  A->>B: hi\n```\n";
    expect(drawMissing(body, [{ screen: "a.b", from: undefined }], syntax)).toBe(body);
    for (const source of ["flowchart LR", "graph TD;a-->b", "%% a note\n\nflowchart", "---\ntitle: Add\n---\nflowchart TD", '%%{init: {\n"theme": "base"}}%%\ngraph LR']) expect(isFlowchart(source), source).toBe(true);
    for (const source of ["", "stateDiagram-v2", "gitGraph", "flowchart-elk TD", "%% flowchart\nsequenceDiagram", "---\ntitle: flowchart\n---\npie"]) expect(isFlowchart(source), source).toBe(false);
  });
});

describe("the step builder", () => {
  const screen = (id: string, names: string[], edges: { region: string; to: string }[] = []) => ({ id, title: id, layout: names.map((name) => ({ name, children: [] })), edges });
  const model = { screens: [screen("plants.add", ["name"]), screen("plants.list", ["add"], [{ region: "add", to: "plants.add" }])] } as unknown as Model;
  const flow = { id: "add", entry: "plants.list", steps: [] } as unknown as Flow;
  const add = vi.fn();
  const draw = () => act(() => render(h(StepBuilder, { flow, model, add }), document.body));
  const press = (name: string) => act(() => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)?.click());
  afterEach(() => {
    render(null, document.body);
    forgetDrafts();
    add.mockClear();
  });

  it("starts on the entry screen, follows its link and writes both steps", async () => {
    await draw();
    const [first, uses] = [...document.querySelectorAll("select")];
    expect(first?.value).toBe("plants.list");
    if (!uses) throw new Error("no region menu");
    await act(() => {
      uses.value = "add";
      uses.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await press("Add another step");
    expect(document.querySelectorAll("select")[2]?.value).toBe("plants.add");
    await press("Write these 2 steps");
    expect(add.mock.calls[0]?.[0]).toContain("1. Choose @plants.list#add, which opens @plants.add.\n2. Look at @plants.add.");
  });

  it("keeps the rows while the reader looks elsewhere, and removes one", async () => {
    await draw();
    await press("Add another step");
    render(null, document.body);
    await draw();
    expect(document.querySelectorAll("li")).toHaveLength(2);
    await press("Remove step 2");
    expect(document.querySelectorAll("li")).toHaveLength(1);
  });

  it("does not write a kept step whose screen or region is gone, until another is chosen", async () => {
    const drawWith = (screens: unknown[]) => act(() => render(h(StepBuilder, { flow, model: { screens } as unknown as Model, add }), document.body));
    const choose = (at: number, value: string) => act(() => {
      const menu = document.querySelectorAll("select")[at];
      if (!menu) throw new Error(`no menu ${at}`);
      menu.value = value;
      menu.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await draw();
    await choose(1, "add");
    await press("Add another step");
    render(null, document.body);

    await drawWith([screen("plants.list", ["search"])]);
    expect(document.querySelector("[role=alert]")?.textContent).toBe("Choose what step 1 uses. Choose another screen for step 2. The one chosen before was removed or renamed.");
    expect([...document.querySelectorAll("select")].map((menu) => menu.value)).toEqual(["plants.list", "add", "plants.add", ""]);
    await press("Write these 2 steps");
    expect(add).not.toHaveBeenCalled();

    await choose(1, "search");
    await choose(2, "plants.list");
    expect(document.querySelector("[role=alert]")).toBeNull();
    await press("Write these 2 steps");
    expect(add.mock.calls[0]?.[0]).toContain("1. Choose @plants.list#search.\n2. Look at @plants.list.");
  });

  it("asks for a screen when the project has none", () => {
    render(h(StepBuilder, { flow, model: { screens: [] } as unknown as Model, add }), document.body);
    expect(document.body.textContent).toContain("Add a screen first");
  });
});

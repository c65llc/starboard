// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Diagnostic, Flow } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { syntax } from "./ref-pattern.ts";
import { bodyMarks, diff, newFlowProblem, saveOps, splitFlow } from "../../src/flows/body.ts";

const FILE = "docs/flows/flows/a.md";
const text = "---\nid: a\ntitle: A\nstatus: shipped\nentry: x.y\n---\n\n## Steps\n\n1. Tap @x.y#nope.\n2. Go.\n";

describe("splitFlow", () => {
  it("splits at the --- that closes the front matter, as core does", () => {
    const parts = splitFlow(text);
    expect(parts.head).toBe("---\nid: a\ntitle: A\nstatus: shipped\nentry: x.y\n---\n");
    expect(parts.body).toBe("\n## Steps\n\n1. Tap @x.y#nope.\n2. Go.\n");
    expect(parts.bodyLine).toBe(7);
    expect(parts.head + parts.body).toBe(text);
  });

  it("takes the whole file as body without front matter, or when it is never closed", () => {
    expect(splitFlow("# A\n")).toEqual({ head: "", body: "# A\n", bodyLine: 1 });
    expect(splitFlow("---\nid: a\n")).toEqual({ head: "", body: "---\nid: a\n", bodyLine: 1 });
  });

  it("reads CRLF as LF and ignores a byte order mark", () => {
    expect(splitFlow("﻿---\r\nid: a\r\n--- \r\nbody\r\n")).toEqual({ head: "---\nid: a\n--- \n", body: "body\n", bodyLine: 4 });
  });
});

const diag = (line: number | undefined, message: string, more: Partial<Diagnostic> = {}): Diagnostic => ({
  rule: "ref-unresolved",
  severity: "error",
  file: FILE,
  path: "",
  message,
  ...(line === undefined ? {} : { line }),
  ...more,
});

describe("bodyMarks", () => {
  const body = splitFlow(text).body;

  it("keeps this file's findings, on body lines, over the reference they name", () => {
    const { marks, outside } = bodyMarks(
      [
        diag(10, "@x.y#nope: x.y has no region nope in any layout"),
        diag(11, "step has no reference", { rule: "step-without-ref", severity: "warn" }),
        diag(3, "status must be shipped or proposed", { rule: "flow-frontmatter-invalid" }),
        diag(undefined, "the whole file", { rule: "flow-stale" }),
        diag(10, "elsewhere", { file: "docs/flows/flows/b.md" }),
      ],
      FILE,
      7,
      body,
      syntax,
    );
    expect(marks).toEqual([
      { line: 4, fileLine: 10, from: 7, to: 16, severity: "error", rule: "ref-unresolved", message: "@x.y#nope: x.y has no region nope in any layout" },
      { line: 5, fileLine: 11, from: 0, to: 6, severity: "warning", rule: "step-without-ref", message: "step has no reference" },
    ]);
    expect(outside.map((d) => d.message)).toEqual(["status must be shipped or proposed", "the whole file"]);
  });

  it("puts a finding past the body's end on its last line", () => {
    const { marks } = bodyMarks([diag(99, "late")], FILE, 7, "a\nbc", syntax);
    expect(marks).toEqual([{ line: 2, fileLine: 8, from: 0, to: 2, severity: "error", rule: "ref-unresolved", message: "late" }]);
  });

  it("underlines the reference itself, not a longer one that starts with it", () => {
    const { marks } = bodyMarks([diag(7, "@x.y#nope: no region nope")], FILE, 7, "Tap @x.y#nope-more, then @x.y#nope.", syntax);
    expect(marks[0]).toMatchObject({ from: 25, to: 34 });
  });

  it("marks one character on an empty line", () => {
    const { marks } = bodyMarks([diag(7, "x")], FILE, 7, "\nb", syntax);
    expect(marks[0]).toMatchObject({ line: 1, from: 0, to: 0 });
  });
});

const flow: Flow = { id: "a", file: FILE, title: "A", status: "shipped", entry: "x.y", frontMatterId: "a", actors: [], platforms: [], steps: [], screens: ["x.y"], hasSections: true, description: "", path: { places: [], comments: [] } };

describe("saveOps", () => {
  it("is nothing when neither the body nor a field changed", () => {
    expect(saveOps(flow, text, splitFlow(text).body, {})).toEqual({ ops: [], invalid: [], emptyStep: 0 });
    expect(saveOps(flow, text, splitFlow(text).body, { title: "A", actors: "" })).toEqual({ ops: [], invalid: [], emptyStep: 0 });
  });

  it("sets each changed field, lists as lists, and writes a changed body", () => {
    expect(saveOps(flow, text, "new body\n", { title: "B", status: "proposed", actors: "organizer, member ,", id: "a2" })).toEqual({
      ops: [
        { op: "setFlowMeta", flow: "a", key: "title", value: "B" },
        { op: "setFlowMeta", flow: "a", key: "status", value: "proposed" },
        { op: "setFlowMeta", flow: "a", key: "actors", value: ["organizer", "member"] },
        { op: "setFlowMeta", flow: "a", key: "id", value: "a2" },
        { op: "writeFlowBody", flow: "a", value: "new body\n" },
      ],
      invalid: [],
      emptyStep: 0,
    });
  });

  it("removes an emptied optional field, and holds back an emptied required one", () => {
    const withActors = { ...flow, actors: ["organizer"] };
    expect(saveOps(withActors, text, splitFlow(text).body, { actors: " ", title: "", entry: "" })).toEqual({
      ops: [{ op: "setFlowMeta", flow: "a", key: "actors", value: null }],
      invalid: ["title", "entry"],
      emptyStep: 0,
    });
  });
});

describe("diff", () => {
  it("is the span between the common start and end", () => {
    expect(diff("a  b\n", "a b\n")).toEqual({ from: 2, to: 3, insert: "" });
    expect(diff("abc", "abc\n")).toEqual({ from: 3, to: 3, insert: "\n" });
    expect(diff("x", "y")).toEqual({ from: 0, to: 1, insert: "y" });
    expect(diff("aaa", "aa")).toEqual({ from: 2, to: 3, insert: "" });
  });
});

describe("newFlowProblem", () => {
  const pattern = "^[a-z][a-z0-9-]*$"; // core's flowIdPattern (core/core_test.go TestModelVocabularies pins it)
  it("checks the ID against core's form, then that it is new, then the title", () => {
    expect(newFlowProblem({ id: " ", title: "x" }, [flow], pattern)).toMatch(/Enter an ID/);
    expect(newFlowProblem({ id: "Plan a day", title: "x" }, [flow], pattern)).toMatch(/lower-case letters/);
    expect(newFlowProblem({ id: "a", title: "x" }, [flow], pattern)).toMatch(/already exists/);
    expect(newFlowProblem({ id: "plan-a-day", title: " " }, [flow], pattern)).toBe("Enter a title.");
    expect(newFlowProblem({ id: " plan-a-day ", title: "Plan a day" }, [flow], pattern)).toBeNull();
  });
});

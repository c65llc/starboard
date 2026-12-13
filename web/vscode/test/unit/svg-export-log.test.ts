// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Files } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { MAX_SVG_EXPORTS, SvgExportLog } from "../../src/svg-export-log.ts";

const files: Files = { "starboard.yaml": "private registry", "screens/home.yaml": "private screen" };
const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>é🌲</text></svg>';

function record(log: SvgExportLog, text = svg, source = files): void {
  expect(log.begin(source).record(text)).toBe(true);
}

describe("SVG export authorization", () => {
  it("admits only a renderer result and consumes a grant once", () => {
    const log = new SvgExportLog();
    expect(log.claim(svg, files)).toBeUndefined();
    record(log);
    const grant = log.claim(svg, files);
    expect(grant?.isCurrent(files)).toBe(true);
    expect(log.claim(svg, files)).toBeUndefined();
  });

  it("requires exact SVG bytes, including Unicode and trailing whitespace", () => {
    const log = new SvgExportLog();
    record(log);
    for (const text of [svg + "\n", svg.replace("é", "e\u0301"), svg.replace("🌲", "🌳")]) {
      expect(log.claim(text, files)).toBeUndefined();
    }
    expect(log.claim(svg, files)?.isCurrent(files)).toBe(true);
  });

  it("checks own file names, text, additions and removals", () => {
    const changed: Files[] = [
      { ...files, "screens/home.yaml": "new screen" },
      { ...files, "extra.yaml": "" },
      { "starboard.yaml": "private registry" },
      { "renamed.yaml": "private registry", "screens/home.yaml": "private screen" },
    ];
    for (const source of changed) {
      const log = new SvgExportLog();
      record(log);
      expect(log.claim(svg, source)).toBeUndefined();
      expect(log.claim(svg, files)?.isCurrent(source)).toBe(false);
    }
  });

  it("canonicalizes object insertion order and ignores inherited properties", () => {
    const log = new SvgExportLog();
    record(log);
    const reordered: Files = Object.assign(Object.create({ "inherited.yaml": "other" }) as Files, {
      "screens/home.yaml": "private screen", "starboard.yaml": "private registry",
    });
    expect(log.claim(svg, reordered)?.isCurrent(files)).toBe(true);
  });

  it("does not confuse path and text boundaries or missing and empty files", () => {
    const log = new SvgExportLog();
    record(log, svg, { a: "b:c" });
    expect(log.claim(svg, { "a:b": "c" })).toBeUndefined();
    expect(log.claim(svg, { a: "b:c", empty: "" })).toBeUndefined();
    expect(log.claim(svg, { a: "b:c" })?.isCurrent({ a: "b:c" })).toBe(true);
  });

  it("captures sources before rendering and remains independent of later mutation", () => {
    const log = new SvgExportLog();
    const mutable: Files = { ...files };
    const receipt = log.begin(mutable);
    mutable["screens/home.yaml"] = "changed while rendering";
    expect(receipt.record(svg)).toBe(true);
    expect(log.claim(svg, mutable)).toBeUndefined();
    expect(log.claim(svg, files)?.isCurrent(files)).toBe(true);
  });

  it("allows a render receipt to record only once", () => {
    const log = new SvgExportLog();
    const receipt = log.begin(files);
    expect(receipt.record(svg)).toBe(true);
    expect(receipt.record("second SVG")).toBe(false);
    expect(log.claim("second SVG", files)).toBeUndefined();
    expect(log.claim(svg, files)).toBeDefined();
    expect(log.claim(svg, files)).toBeUndefined();
  });

  it("clear invalidates existing results and render receipts still in flight", () => {
    const log = new SvgExportLog();
    record(log);
    const pending = log.begin(files);
    log.clear();
    expect(log.claim(svg, files)).toBeUndefined();
    expect(pending.record(svg)).toBe(false);
    expect(log.claim(svg, files)).toBeUndefined();
  });

  it("clear invalidates claimed grants even when the source changes away and back", () => {
    const log = new SvgExportLog();
    record(log);
    const grant = log.claim(svg, files);
    expect(grant?.isCurrent(files)).toBe(true);
    log.clear();
    log.clear();
    record(log);
    expect(grant?.isCurrent(files)).toBe(false);
    expect(log.claim(svg, files)?.isCurrent(files)).toBe(true);
  });

  it("retains the newest bounded render results", () => {
    const log = new SvgExportLog();
    for (let index = 0; index <= MAX_SVG_EXPORTS; index++) record(log, `svg-${index}`);
    expect(log.claim("svg-0", files)).toBeUndefined();
    for (let index = 1; index <= MAX_SVG_EXPORTS; index++) {
      expect(log.claim(`svg-${index}`, files)?.isCurrent(files)).toBe(true);
    }
  });

  it("selects a matching source when two renders produced the same SVG", () => {
    const log = new SvgExportLog();
    const newer = { ...files, "screens/home.yaml": "newer" };
    record(log);
    record(log, svg, newer);
    expect(log.claim(svg, files)?.isCurrent(files)).toBe(true);
    expect(log.claim(svg, newer)?.isCurrent(newer)).toBe(true);
  });

  it("keeps panel authorization independent", () => {
    const first = new SvgExportLog();
    const second = new SvgExportLog();
    record(first);
    record(second);
    first.clear();
    expect(first.claim(svg, files)).toBeUndefined();
    expect(second.claim(svg, files)?.isCurrent(files)).toBe(true);
  });
});

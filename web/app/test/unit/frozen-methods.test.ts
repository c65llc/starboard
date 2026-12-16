// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { parseAst } from "vite";
import { describe, expect, it } from "vitest";

import { defineOwnMethods } from "../../vite.frozen-methods.ts";

describe("Mermaid packages under the desktop prototype freeze", () => {
  it("replaces inherited method assignment and preserves its expression value", () => {
    const input = "const result = target.valueOf = function convert() { return this.value; };";
    expect(defineOwnMethods(input)).toContain('Object.defineProperty(holder,"valueOf",');
    expect(defineOwnMethods(input)).toContain("(target,(function convert() { return this.value; }))");
  });
  it("keeps the grouping and offsets for parenthesized dependencies", () => {
    const input = 'const caption = "entrée"; const assign = target.toString = (function stringify() { return caption; });';
    const updated = defineOwnMethods(input);
    expect(() => parseAst(updated)).not.toThrow();
    expect(updated).toContain('const caption = "entrée";');
    expect(updated).toContain("Object.defineProperty(holder");
  });
  it("leaves unrelated assignments and deliberate Object.prototype code alone", () => {
    const input = "cache.valid = true; Object.prototype.toString = format; sample[key] = text;";
    expect(defineOwnMethods(input)).toBe(input);
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { parseAst } from "vite";
import type { Plugin } from "vite";

interface AstNode {
  type: string;
  start: number;
  end: number;
  [property: string]: unknown;
}

function astNode(value: unknown): AstNode | null {
  if (value === null || typeof value !== "object") return null;
  const node = value as Partial<AstNode>;
  return typeof node.type === "string" && typeof node.start === "number" && typeof node.end === "number" ? node as AstNode : null;
}

/** Make dependencies create their own methods even if the inherited property is frozen. */
export function defineOwnMethods(code: string): string {
  const edits: { start: number; end: number; insert: string }[] = [];
  function visit(item: unknown): void {
    if (Array.isArray(item)) {
      for (const child of item) visit(child);
      return;
    }
    const node = astNode(item);
    if (!node) return;
    if (node.type === "AssignmentExpression" && node["operator"] === "=") {
      const member = astNode(node["left"]);
      const value = astNode(node["right"]);
      const property = astNode(member?.["property"])?.["name"];
      const object = astNode(member?.["object"]);
      if (member?.type === "MemberExpression" && !member["computed"] && value && object &&
        (property === "valueOf" || property === "toString")) {
        const target = code.slice(object.start, object.end);
        const assign = /^\s*=\s*/.exec(code.slice(member.end, value.start));
        if (target !== "Object.prototype" && assign) {
          // Keep the assignment's expression value for libraries that chain it.
          edits.push({
            start: node.start, end: member.end + assign[0].length,
            insert: '((holder,value)=>(Object.defineProperty(holder,' + JSON.stringify(property) +
              ',{value,enumerable:true,configurable:true,writable:true}),value))(' + target + ',(',
          });
          edits.push({ start: node.end, end: node.end, insert: "))" });
        }
      }
    }
    for (const child of Object.values(node)) if (typeof child === "object") visit(child);
  }
  visit(parseAst(code));
  let result = code;
  for (const edit of edits.sort((a, b) => b.start - a.start || b.end - a.end)) {
    result = result.slice(0, edit.start) + edit.insert + result.slice(edit.end);
  }
  return result;
}

/** Repair Mermaid's pinned dependency builds at bundling time while keeping Tauri's prototype freeze. */
export function frozenMermaidMethods(): Plugin {
  const diagramPackage = /\/node_modules\/(?:mermaid|@mermaid-js\/parser|dayjs|d3-[^/]+|lodash-es|cytoscape)\//;
  return {
    name: "starboard-frozen-mermaid-methods",
    enforce: "pre",
    apply: "build",
    transform(code, id) {
      if (!diagramPackage.test(id) || !/\.[mc]?js$/.test(id) || !/\.(?:valueOf|toString)\b/.test(code)) return null;
      const fixed = defineOwnMethods(code);
      return fixed === code ? null : { code: fixed, map: null };
    },
  };
}

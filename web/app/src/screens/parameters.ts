// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

/** One local scalar draft; unchanged displayed values retain their source tag. */
export interface ParameterRow {
  name: string;
  value: string;
  original?: { value: string; source: string };
}

function displayScalar(source: string): string {
  const match = /^!!(str|int|float|bool|timestamp) (.+)$/.exec(source);
  if (!match) return source;
  try {
    const lexical: unknown = JSON.parse(match[2] ?? "");
    if (typeof lexical !== "string") return source;
    return match[1] === "str" ? JSON.stringify(lexical) : lexical;
  } catch { return source; }
}

/** parameterRows creates independent name/value drafts without numeric conversion. */
export function parameterRows(params: Record<string, string> = {}, sources: Record<string, string> = {}): ParameterRow[] {
  return Object.entries(params).map(([name, text]) => {
    const source = (Object.hasOwn(sources, name) ? sources[name] : undefined) ?? JSON.stringify(text);
    const value = displayScalar(source);
    return { name, value, original: { value, source } };
  });
}

/**
 * parameterSource prepares one optional params mapping for preview. Names must
 * match the registry's public pattern and be unique; values remain source text
 * for authoritative core validation of scalar/null/nested values. Empty rows
 * remove the optional mapping. No input or host files are changed.
 */
export function parameterSource(rows: readonly ParameterRow[], to: string): { source: string } | { problem: string } {
  if (rows.length === 0) return { source: "null" };
  if (!to) return { problem: "Set Navigates to before adding link parameters." };
  const names = new Set<string>();
  const fields: string[] = [];
  for (const row of rows) {
    if (!/^[a-z][a-z0-9-]*$/.test(row.name)) return { problem: "Parameter names must start with a lowercase letter and use lowercase letters, numbers or hyphens. Fix the name and preview again." };
    if (names.has(row.name)) return { problem: `Parameter ${row.name} appears twice. Use a unique name and preview again.` };
    if (!row.value.trim()) return { problem: `Enter a scalar value for ${row.name}; use two quotes for empty text. Then preview again.` };
    names.add(row.name);
    const value = row.original?.value === row.value ? row.original.source : row.value.trim();
    // Indent after every YAML line break without changing separators preserved in quoted scalars.
    fields.push(`${JSON.stringify(row.name)}:\n  ${value.replace(/\r\n?|\n|\u0085|\u2028|\u2029/g, "$&  ")}`);
  }
  return { source: fields.join("\n") };
}

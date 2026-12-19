// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useState } from "preact/hooks";

export type PropertyKind = "text" | "strings" | "stringMap" | "files" | "status" | "comp" | "fidelity" | "object" | "array" | "width";
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");
const stringMap = (value: unknown): boolean => isObject(value) && Object.values(value).every((item) => typeof item === "string");

function providerComp(value: unknown): boolean {
  if (!isObject(value) || !Object.keys(value).every(key => ["figma", "penpot", "file", "version"].includes(key))) return false;
  if (Object.hasOwn(value, "figma") === Object.hasOwn(value, "penpot")) return false;
  const source = value["figma"] ?? value["penpot"];
  const file = value["file"];
  return typeof source === "string" && source.length > 0 && typeof file === "string" &&
    file.split("/").every(part => part !== "" && part !== "." && part !== "..") && !/[:\\\0]/.test(file) && /\.png$/i.test(file) &&
    (!Object.hasOwn(value, "version") || (typeof value["version"] === "string" && value["version"].length > 0));
}

const comp = (value: unknown): boolean => typeof value === "string" || (isObject(value) && Object.values(value).every(item => typeof item === "string" || providerComp(item)));

/** Parse one supported property's form value before dispatching a source edit. */
export function parseProperty(text: string, kind: PropertyKind): { value: unknown } | { problem: string } {
  const input = text.trim();
  if (!input) return { value: null };
  if (kind === "text") return { value: input };
  if (kind === "fidelity") return ["matched", "drifted", "waived"].includes(input) ? { value: input } : { problem: "Use matched, drifted or waived; or clear to remove." };
  if (kind === "width") {
    const number = Number(input);
    if (Number.isSafeInteger(number) && number > 0) return { value: number };
    if (/^[1-9][0-9]*\/[1-9][0-9]*$/.test(input)) return { value: input };
    return { problem: "Use a positive pixel width or a fraction such as 1/3." };
  }
  try {
    const value: unknown = JSON.parse(input);
    if (value === null) return { value: null };
    const valid = kind === "strings" ? strings(value)
      : kind === "stringMap" ? stringMap(value)
      : kind === "files" ? isObject(value) && Object.values(value).every(strings)
      : kind === "status" ? (typeof value === "string" && ["shipped", "proposed"].includes(value)) || (isObject(value) && Object.values(value).every((status) => status === "shipped" || status === "proposed"))
      : kind === "comp" ? comp(value)
      : kind === "array" ? Array.isArray(value)
      : isObject(value);
    return valid ? { value } : { problem: `The value has the wrong shape for ${kind}. Check the property and apply again.` };
  } catch { return { problem: "This is not valid JSON. Fix it before applying the property." }; }
}

/** One explicit property edit; unrelated fields and variants never enter its set. */
export function PropertyField({ label, kind, value, commit, source, commitSource }: { label: string; kind: PropertyKind; value: unknown; commit(value: unknown): void; source?: string | undefined; commitSource?: ((source: string) => void) | undefined }) {
  const usesSource = source !== undefined && commitSource !== undefined;
  const initial = usesSource ? source : value === undefined || value === null ? "" : kind === "text" || kind === "width" || kind === "fidelity" ? String(value) : JSON.stringify(value, null, 2);
  const [text, setText] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const simple = kind === "text" || kind === "width" || kind === "fidelity";
  const id = `property-${label.replace(/[^a-zA-Z0-9]/g, "-")}`;
  const apply = () => {
    if (usesSource) { setProblem(null); commitSource(text.trim() || "null"); return; }
    const parsed = parseProperty(text, kind);
    if ("problem" in parsed) { setProblem(parsed.problem); return; }
    setProblem(null);
    commit(parsed.value);
  };
  return (
    <div class="field">
      <label for={id}>{label}</label>
      {simple ? <input id={id} value={text} onInput={(event) => setText(event.currentTarget.value)} />
        : <textarea id={id} rows={4} value={text} spellcheck={false} onInput={(event) => setText(event.currentTarget.value)} />}
      {usesSource ? <small class="field__hint">YAML values preserve parameter types. Changes are validated before saving.</small> : null}
      {problem ? <p role="alert">{problem}</p> : null}
      <button type="button" class="button button--small" disabled={text === initial} onClick={apply}>Apply {label}</button>
      {usesSource ? <button type="button" class="button button--small" disabled={text === initial} onClick={() => { setText(initial); setProblem(null); }}>Reset {label}</button> : null}
    </div>
  );
}

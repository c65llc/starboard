// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useLayoutEffect, useRef, useState } from "preact/hooks";

import { plainProblem } from "../screens/plain-problem.ts";
import { app } from "../store.ts";

export type PropertyKind = "text" | "strings" | "stringMap" | "files" | "status" | "comp" | "fidelity" | "object" | "array" | "width";
const WRONG_SHAPE: Partial<Record<PropertyKind, string>> = {
  strings: 'Write a list of names, such as ["empty", "editing"].',
  stringMap: 'Write one value for each name, such as {"web": "path.png"}.',
  files: 'Write a list of paths for each platform, such as {"web": ["src/app.tsx"]}.',
  status: 'Write "shipped" or "proposed", or one for each platform, such as {"web": "shipped"}.',
  comp: 'Write a path, or one for each form factor, such as {"phone": "designs/phone.png"}.',
  object: "Write the fields between { and }.",
  array: "Write the entries between [ and ].",
};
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
    return valid ? { value } : { problem: `${WRONG_SHAPE[kind] ?? "The value has the wrong shape."}` };
  } catch { return { problem: "This is not valid JSON. Check its quotes, commas and brackets." }; }
}

interface Props {
  label: string;
  kind: PropertyKind;
  value: unknown;
  commit(value: unknown): void;
  source?: string | undefined;
  commitSource?: ((source: string) => void) | undefined;
  /** check tries source without writing it, and rejects with what is wrong. */
  check?: ((source: string) => Promise<void>) | undefined;
}

/**
 * PropertyField is one property as the file has it. It saves when it is
 * left, like the other fields; text that cannot be saved stays, with the
 * reason under it. Unrelated fields and variants never enter its edit.
 */
export function PropertyField({ label, kind, value, commit, source, commitSource, check }: Props) {
  const usesSource = source !== undefined && commitSource !== undefined;
  const initial = usesSource ? source : value === undefined || value === null ? "" : kind === "text" || kind === "width" || kind === "fidelity" ? String(value) : JSON.stringify(value, null, 2);
  const [text, setText] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  // The latest check asked for: an earlier one's answer is about older text.
  const asked = useRef(0);
  const isShown = useRef(true);
  const refused = useRef<string | null>(null);
  // Text refused as its reader leaves for another region or view goes with the field, so the notice says it.
  const say = (why: string) => { app.notice.value = `${label}: not saved. ${why}`; };
  useLayoutEffect(() => () => {
    isShown.current = false;
    if (refused.current !== null) say(refused.current);
  }, []);
  const refuse = (why: string | null) => {
    refused.current = why;
    setProblem(why);
    if (why !== null && !isShown.current) say(why);
  };
  const id = `property-${label.replace(/[^a-zA-Z0-9]/g, "-")}`;
  const save = async () => {
    const request = ++asked.current;
    if (text === initial) return;
    if (!usesSource) {
      const parsed = parseProperty(text, kind);
      if ("problem" in parsed) return refuse(parsed.problem);
      refuse(null);
      return commit(parsed.value);
    }
    const written = text.trim() || "null";
    // The check is of these files: a change to them meanwhile, or another
    // project, may have moved what the text belongs to.
    const files = app.files.value;
    try {
      await check?.(written);
    } catch (error) {
      if (request === asked.current) refuse(plainProblem(error instanceof Error ? error.message : String(error)));
      return;
    }
    if (request !== asked.current) return;
    if (files !== app.files.value) {
      refuse(isShown.current ? "The project changed while this was checked. Leave the field again to save it." : "The project changed while your text was checked. Enter it again.");
      return;
    }
    refuse(null);
    commitSource(written);
  };
  const discard = () => {
    asked.current++;
    setText(initial);
    refuse(null);
  };
  return (
    <div class="field">
      <label for={id}>{label}</label>
      <textarea
        id={id}
        rows={4}
        value={text}
        spellcheck={false}
        aria-invalid={problem !== null ? true : undefined}
        aria-describedby={problem !== null ? `${id}-problem` : undefined}
        onInput={(event) => {
          asked.current++;
          setText(event.currentTarget.value);
        }}
        onBlur={() => void save()}
      />
      {problem ? <p class="field__problem" role="alert" id={`${id}-problem`}>Not saved. {problem}</p> : null}
      {text !== initial ? (
        // Pressing it must not first leave the field, which saves.
        <button type="button" class="button button--small" onMouseDown={(event) => event.preventDefault()} onClick={discard}>
          Discard change to {label}
        </button>
      ) : null}
    </div>
  );
}

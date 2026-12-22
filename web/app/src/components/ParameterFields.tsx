// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { TargetedFocusEvent, TargetedKeyboardEvent } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { plainProblem } from "../screens/plain-problem.ts";
import { parameterRows, parameterSource } from "../screens/parameters.ts";
import type { ParameterRow } from "../screens/parameters.ts";
import { app } from "../store.ts";

interface Props {
  to: string;
  params?: Record<string, string> | undefined;
  sources?: Record<string, string> | undefined;
  version?: object | undefined;
  /** Validate a draft without writes; reject with its original actionable cause. */
  preview(source: string): Promise<void>;
  /** Apply through the existing save/history transaction, which reports its outcome. */
  commit(source: string): void;
}

/**
 * mergeRows is saved, what the file now holds, with what was typed since sent
 * went to be written: a row still as it was sent takes the file's value, and
 * one changed, added or removed since stays so. Rows keep their identity
 * until they are edited.
 */
function mergeRows(saved: ParameterRow[], sent: ParameterRow[], typed: ParameterRow[]): ParameterRow[] {
  const kept = typed.flatMap((row) => sent.includes(row) ? saved.filter(({ name }) => name === row.name) : [row]);
  return [...kept, ...saved.filter(({ name }) => !sent.some((row) => row.name === name) && !kept.some((row) => row.name === name))];
}

/**
 * ParameterFields are what a link opens its screen with: a name and a value
 * each. They save when a parameter is left (or on Enter), once core has
 * taken the values without writing them; one it refuses stays as typed,
 * with the reason.
 */
export function ParameterFields({ to, params, sources, version, preview, commit }: Props) {
  const initial = parameterRows(params, sources);
  const saved = JSON.stringify(initial);
  const [rows, setRows] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const sequence = useRef(0);
  const fieldset = useRef<HTMLFieldSetElement>(null);
  const shouldFocusNew = useRef(false);
  useLayoutEffect(() => {
    if (!shouldFocusNew.current) return;
    shouldFocusNew.current = false;
    fieldset.current?.querySelector<HTMLInputElement>(`input[aria-label="Parameter ${rows.length} name"]`)?.focus();
  }, [rows.length]);
  // Leaving a parameter for another region or view saves it too: the check then ends after the fields are gone.
  const isShown = useRef(true);
  const refused = useRef<string | null>(null);
  useLayoutEffect(() => () => {
    isShown.current = false;
    if (refused.current !== null) app.notice.value = `Link parameters: not saved. ${refused.current}`;
  }, []);
  const refuse = (why: string | null) => {
    refused.current = why;
    setProblem(why);
    if (why !== null && !isShown.current) app.notice.value = `Link parameters: not saved. ${why}`;
  };
  const latest = useRef(rows);
  latest.current = rows;
  // The rows last sent to be written, and those still being checked.
  const sent = useRef<ParameterRow[] | null>(null);
  const checking = useRef<ParameterRow[] | null>(null);
  const shown = useRef(saved);
  useEffect(() => {
    // A check of the files as they were says nothing of the ones there now.
    sequence.current++;
    if (shown.current !== saved) {
      shown.current = saved;
      const own = sent.current;
      sent.current = null;
      // What the file now holds is what to edit from, but typing since this form's own save stays.
      if (own === null || own === latest.current) {
        checking.current = null;
        setRows(initial);
        refuse(null);
        return;
      }
      const merged = mergeRows(initial, own, latest.current);
      setRows(merged);
      if (checking.current !== null) checking.current = merged;
    }
    if (checking.current !== null) void save(checking.current);
  }, [version, saved]);
  const isChanged = JSON.stringify(rows) !== saved;
  const update = (next: ParameterRow[]) => {
    sequence.current++;
    checking.current = null;
    refuse(null);
    setRows(next);
  };

  const save = async (next: ParameterRow[]) => {
    if (JSON.stringify(next) === saved) return;
    const built = parameterSource(next, to);
    if ("problem" in built) { refuse(built.problem); return; }
    const request = ++sequence.current;
    checking.current = next;
    refuse(null);
    const files = app.files.value;
    try {
      await preview(built.source);
    } catch (error) {
      if (sequence.current !== request) return;
      checking.current = null;
      refuse(plainProblem(error instanceof Error ? error.message : String(error)));
      return;
    }
    if (sequence.current !== request) return;
    if (files !== app.files.value) refuse("The project changed while they were checked. Enter them again.");
    else {
      checking.current = null;
      sent.current = next;
      commit(built.source);
    }
  };
  const leave = (event: TargetedFocusEvent<HTMLElement>) => {
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) void save(rows);
  };
  const enter = (event: TargetedKeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    void save(rows);
  };

  return <fieldset ref={fieldset} class="inspector__parameters">
    <legend>Link parameters</legend>
    {!to ? <p class="field__hint">Set Navigates to before adding link parameters.</p> : null}
    {to && rows.length > 0 ? <p class="field__hint">A value is text in quotes, a number, true or false.</p> : null}
    {rows.map((row, index) => <div key={index} role="group" aria-label={row.name ? `Parameter ${row.name}` : `New parameter ${index + 1}`} onFocusOut={leave} onKeyDown={enter}>
      <label class="field"><span>Parameter {index + 1} name</span><input aria-label={`Parameter ${index + 1} name`} value={row.name} disabled={!to} onInput={event => update(rows.map((item, at) => at === index ? { ...item, name: event.currentTarget.value } : item))} /></label>
      <label class="field"><span>Parameter {index + 1} value</span><input aria-label={`Parameter ${index + 1} value`} value={row.value} disabled={!to} onInput={event => update(rows.map((item, at) => at === index ? { ...item, value: event.currentTarget.value } : item))} /></label>
      <button type="button" class="button button--small" disabled={!to} onMouseDown={event => event.preventDefault()} onClick={() => { const next = rows.filter((_item, at) => at !== index); update(next); void save(next); }}>Remove parameter {index + 1}</button>
    </div>)}
    <button type="button" class="button button--small" disabled={!to} onClick={() => { shouldFocusNew.current = true; update([...rows, { name: "", value: '""' }]); }}>Add parameter</button>
    {problem ? <p class="field__problem" role="alert">Not saved. {problem}</p> : null}
    {problem && isChanged ? <button type="button" class="button button--small" onMouseDown={event => event.preventDefault()} onClick={() => update(initial)}>Discard changes to parameters</button> : null}
  </fieldset>;
}

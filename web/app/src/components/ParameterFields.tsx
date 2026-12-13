// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { parameterRows, parameterSource } from "../screens/parameters.ts";
import type { ParameterRow } from "../screens/parameters.ts";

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

/** Named scalar drafts with explicit preview, save and local reset. */
export function ParameterFields({ to, params, sources, version, preview, commit }: Props) {
  const initial = parameterRows(params, sources);
  const [rows, setRows] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [previewed, setPreviewed] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const sequence = useRef(0);
  const fieldset = useRef<HTMLFieldSetElement>(null);
  const shouldFocusNew = useRef(false);
  useLayoutEffect(() => {
    if (!shouldFocusNew.current) return;
    shouldFocusNew.current = false;
    fieldset.current?.querySelector<HTMLInputElement>(`input[aria-label="Parameter ${rows.length} name"]`)?.focus();
  }, [rows.length]);
  const built = parameterSource(rows, to);
  const isChanged = JSON.stringify(rows) !== JSON.stringify(initial);
  const invalidate = () => {
    sequence.current++;
    setPreviewed(null);
    setProblem(null);
    setBusy(false);
  };
  const update = (next: ParameterRow[]) => { invalidate(); setRows(next); };
  useEffect(() => {
    sequence.current++;
    setPreviewed(null);
    setBusy(false);
    return () => { sequence.current++; };
  }, [version]);

  const inspect = async () => {
    if ("problem" in built) { setProblem(built.problem); return; }
    const request = ++sequence.current;
    setBusy(true);
    setPreviewed(null);
    setProblem(null);
    try {
      await preview(built.source);
      if (sequence.current === request) setPreviewed(built.source);
    } catch (error) {
      if (sequence.current === request) setProblem(`${error instanceof Error ? error.message : String(error)} Fix the parameter and preview again.`);
    } finally {
      if (sequence.current === request) setBusy(false);
    }
  };

  return <fieldset ref={fieldset} class="inspector__parameters">
    <legend>Link parameters</legend>
    <p class="field__hint">Use quoted text, a number, true or false. Preview checks the draft without saving. Reset restores the current values.</p>
    {!to ? <p class="field__hint">Set Navigates to before adding link parameters.</p> : null}
    {rows.map((row, index) => <div key={index} role="group" aria-label={row.name ? `Parameter ${row.name}` : `New parameter ${index + 1}`}>
      <label class="field"><span>Parameter {index + 1} name</span><input aria-label={`Parameter ${index + 1} name`} value={row.name} disabled={!to} onInput={event => update(rows.map((item, at) => at === index ? { ...item, name: event.currentTarget.value } : item))} /></label>
      <label class="field"><span>Parameter {index + 1} value</span><input aria-label={`Parameter ${index + 1} value`} value={row.value} disabled={!to} onInput={event => update(rows.map((item, at) => at === index ? { ...item, value: event.currentTarget.value } : item))} /></label>
      <button type="button" class="button button--small" disabled={!to} onClick={() => update(rows.filter((_item, at) => at !== index))}>Remove parameter {index + 1}</button>
    </div>)}
    <button type="button" class="button button--small" disabled={!to} onClick={() => { shouldFocusNew.current = true; update([...rows, { name: "", value: '""' }]); }}>Add parameter</button>
    {problem ? <p role="alert">{problem}</p> : null}
    <button type="button" class="button button--small" disabled={!to || isBusy || !isChanged} onClick={() => void inspect()}>Preview parameters</button>
    <button type="button" class="button button--small" disabled={!to || isBusy || !isChanged || "problem" in built || built.source !== previewed} onClick={() => {
      if ("source" in built && built.source === previewed) { invalidate(); commit(built.source); }
    }}>Save parameters</button>
    <button type="button" class="button button--small" disabled={!isChanged} onClick={() => update(initial)}>Reset parameters</button>
    <div aria-live="polite">{isBusy ? "Checking parameters…" : previewed ? <><p>Preview: opens {to} with these parameters.</p><pre>{previewed}</pre></> : null}</div>
  </fieldset>;
}

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The inspector's controls. They share one save model: a text field saves on
// Enter or when it is left, everything else as soon as it is used, and none
// has a button to apply it. A value that cannot be saved stays in its field
// with the reason under it.

import { signal } from "@preact/signals";
import type { ComponentChildren, TargetedEvent, TargetedKeyboardEvent } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";

/** A way out of a refused value, offered under it: another value to save, or something to do about it. */
export interface Remedy {
  label: string;
  run(): void;
}

interface TextProps {
  label: string;
  value: string;
  commit(value: string): void;
  list?: string | undefined;
  required?: boolean;
  hint?: string | undefined;
  live?: boolean | undefined;
  placeholder?: string | undefined;
  /** Wraps long text and grows to show all of it (a purpose), instead of scrolling one line; Enter still commits. */
  multiline?: boolean;
  /** Keep the toolbar in sync while a rejected draft is on screen. */
  onProblem?: ((invalid: boolean) => void) | undefined;
  /** What is wrong with a value, in words, or undefined when it can be saved. */
  check?(value: string): string | undefined;
  /** What is saved for a value check passes, when that is not the value as typed: a name made into an ID. */
  tidy?(value: string): string;
  /** Saves only on Enter or its button, for a change that reaches past this field: what the button says for the value typed, and what it will do. */
  confirm?(value: string): { label: string; note: string };
  /** The ways out offered with what check says of value. */
  remedies?(value: string): Remedy[];
}

/**
 * Live fields hold the exact text and cursor while validation redraws the canvas.
 * Other fields commit on Enter or blur, and only when the value differs; what
 * is typed stays through a redraw another field's save causes.
 * Enter always commits a differing value, so pressing it again retries an
 * edit that was refused or reloaded. The change event the browser fires
 * when the field then loses focus does not commit what Enter just did (the
 * prop still holds the old value until the edit lands); typing again
 * clears that.
 */
export function TextField({ label, value, commit, list, required, hint, live, placeholder, multiline, check, tidy, confirm, remedies, onProblem }: TextProps) {
  const [focusedText, setFocusedText] = useState<string | null>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!problem || !onProblem) return;
    onProblem(true);
    return () => onProblem(false);
  }, [problem, onProblem]);
  // The value problem is about, whatever is typed since.
  const refused = useRef("");
  const sent = useRef<string | null>(null);
  const id = useId();
  const displayedText = live ? focusedText ?? value : typed ?? value;
  // A new saved value is the field's again, whoever saved it.
  const shown = useRef(value);
  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    setTyped(null);
    setProblem(undefined);
  }, [value]);
  const control = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const done = (field: HTMLInputElement | HTMLTextAreaElement, enter: boolean) => {
    const next = field.value.trim();
    if (next === value || (!enter && next === sent.current)) {
      if (next === value) {
        setTyped(null);
        setProblem(undefined);
      }
      return;
    }
    if (required && next === "") {
      field.value = value;
      setTyped(null);
      return;
    }
    const wrong = check?.(next);
    refused.current = next;
    setProblem(wrong);
    if (wrong !== undefined) return;
    sent.current = next;
    const kept = tidy?.(next) ?? next;
    if (kept === value) {
      setTyped(null);
      return;
    }
    if (kept !== next) setTyped(kept);
    commit(kept);
  };
  const describedBy = [hint ? `${id}-hint` : "", problem ? `${id}-problem` : ""].filter(Boolean).join(" ");
  // The same handlers on either element: one line, or a purpose that wraps and grows.
  const shared = {
    "aria-label": label,
    "data-live-draft": live ? "" : undefined,
    value: displayedText,
    required,
    placeholder,
    "aria-invalid": problem !== undefined || (live && required && displayedText.trim() === "") ? true : undefined,
    "aria-describedby": describedBy || undefined,
    onFocus: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!live) return;
      sent.current = value;
      setFocusedText(e.currentTarget.value);
    },
    onInput: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!live) {
        sent.current = null;
        setTyped(e.currentTarget.value);
        return;
      }
      const next = e.currentTarget.value;
      const trimmed = next.trim();
      setFocusedText(next);
      if (trimmed === sent.current) return;
      sent.current = trimmed;
      commit(trimmed);
    },
    // A browser may fire change for native undo while focus stays here.
    // Persist on explicit Enter or blur; keep that local undo out of history.
    onChange: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!live && document.activeElement !== e.currentTarget && !confirm) done(e.currentTarget, false);
    },
    onBlur: (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (live) setFocusedText(null);
      else if (!confirm) done(e.currentTarget, false);
    },
    onKeyDown: (e: TargetedKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (!live) done(e.currentTarget, true);
      }
    },
  };
  const asks = confirm && typed !== null && typed.trim() !== value && typed.trim() !== "" ? confirm(typed.trim()) : undefined;
  const waysOut = problem === undefined ? [] : (remedies?.(refused.current) ?? []);
  return (
    <>
    <label class="field">
      <span>{label}</span>
      {multiline ? (
        <textarea ref={(el) => { control.current = el; }} class="field__grow" rows={Math.min(6, Math.max(1, Math.ceil(displayedText.length / 34)))} {...shared} />
      ) : (
        <input ref={(el) => { control.current = el; }} type="text" list={list} {...shared} />
      )}
      {hint ? (
        <small class="field__hint" id={`${id}-hint`}>
          {hint}
        </small>
      ) : null}
      {problem ? (
        <small class="field__problem" role="alert" id={`${id}-problem`}>
          {problem}
        </small>
      ) : null}
    </label>
    {asks ? (
      <div class="field__confirm">
        <button type="button" class="button button--small button--primary" onClick={() => { if (control.current) done(control.current, true); }}>
          {asks.label}
        </button>
        <small class="field__hint">{asks.note}</small>
      </div>
    ) : null}
    {waysOut.length > 0 ? (
      <div class="field__remedies" role="group" aria-label={`${label}: ways to fix it`}>
        {waysOut.map(({ label: text, run }) => (
          <button key={text} type="button" class="button button--small" onClick={() => {
            // The refused text goes: what is saved next may be the value already saved, which would not replace it.
            setTyped(null);
            setProblem(undefined);
            sent.current = null;
            run();
          }}>{text}</button>
        ))}
      </div>
    ) : null}
    </>
  );
}

/** One choice of a Select, when what it says is not its value. */
export interface Choice {
  value: string;
  label: string;
}

export function Select({ label, value, options, commit, hint }: { label: string; value: string; options: readonly (string | Choice)[]; commit(v: string): void; hint?: string | undefined }) {
  const choices = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const all = choices.some((o) => o.value === value) ? choices : [{ value, label: value || "Choose…" }, ...choices];
  return (
    <label class="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => commit(e.currentTarget.value)}>
        {all.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint ? <small class="field__hint">{hint}</small> : null}
    </label>
  );
}

/**
 * pixels reads a pixel field as screens.yaml takes it: a whole number, or
 * null (removing the key) when empty; undefined when it is neither, which
 * commits nothing.
 */
export function pixels(v: string, least = 0): number | null | undefined {
  if (v === "") return null;
  if (!/^\d+$/.test(v)) return undefined;
  const n = Number(v);
  return n >= least && n <= 10000 ? n : undefined;
}

/** PixelsField is a TextField of whole pixels, committing a number, or null when emptied. */
export function PixelsField({ label, value, least, commit }: { label: string; value: number | undefined; least?: number; commit(v: number | null): void }) {
  return (
    <TextField
      label={label}
      value={value === undefined ? "" : String(value)}
      hint="Pixels; leave empty for the default."
      check={(v) => (pixels(v, least) === undefined ? `Enter a whole number of pixels from ${least ?? 0} to 10000.` : undefined)}
      commit={(v) => {
        const n = pixels(v, least);
        if (n !== undefined) commit(n);
      }}
    />
  );
}

/**
 * Checks is a set of names, each a checkbox. With none written the property
 * covers all of them, so all show checked, and checking the last one again
 * commits null: the property is removed and later names are covered too.
 */
export function Checks({ legend, options, value, hint, commit }: { legend: string; options: readonly string[]; value: readonly string[] | undefined; hint?: string | undefined; commit(value: string[] | null): void }) {
  const all = [...options, ...(value ?? []).filter((v) => !options.includes(v))];
  const checked = value === undefined || value.length === 0 ? options : value;
  return (
    <fieldset class="inspector__choices">
      <legend>{legend}</legend>
      <div>
        {all.map((name) => {
          const isOn = checked.includes(name);
          return (
            <label key={name} class="radio">
              <input
                type="checkbox"
                checked={isOn}
                // The property cannot be empty: something has to stay checked.
                disabled={isOn && checked.length === 1}
                onChange={() => {
                  const next = all.filter((n) => (n === name ? !isOn : checked.includes(n)));
                  commit(options.every((n) => next.includes(n)) && next.length === options.length ? null : next);
                }}
              />{" "}
              {name}
            </label>
          );
        })}
        {hint ? <small class="field__hint">{hint}</small> : null}
      </div>
    </fieldset>
  );
}

interface ListProps {
  legend: string;
  /** What one entry is called, such as "state". */
  noun: string;
  values: readonly string[];
  placeholder?: string | undefined;
  hint?: string | undefined;
  /** Whether the order means something, and can be changed. */
  isOrdered?: boolean;
  check?(value: string): string | undefined;
  commit(values: string[]): void;
}

/** AddField adds what is typed in it, on Enter or when it is left, and is then empty for the next one. */
function AddField({ label, placeholder, check, add }: { label: string; placeholder?: string | undefined; check(value: string): string | undefined; add(value: string): void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const id = useId();
  const done = (typed: string) => {
    const value = typed.trim();
    const wrong = value === "" ? undefined : check(value);
    setProblem(wrong);
    if (value === "" || wrong !== undefined) return;
    setText("");
    add(value);
  };
  return (
    <label class="field">
      <span>{label}</span>
      <input
        type="text"
        value={text}
        placeholder={placeholder}
        aria-invalid={problem !== undefined ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        onInput={(e) => setText(e.currentTarget.value)}
        onBlur={(e) => done(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          done(e.currentTarget.value);
        }}
      />
      {problem ? (
        <small class="field__problem" role="alert" id={`${id}-problem`}>
          {problem}
        </small>
      ) : null}
    </label>
  );
}

/** ListField is a list of names or paths: a field each, and an empty one that adds what is typed in it. */
export function ListField({ legend, noun, values, placeholder, hint, isOrdered, check, commit }: ListProps) {
  const checked = (at: number) => (v: string) => (v !== "" && values.some((other, i) => i !== at && other === v) ? `${v} is already in the list.` : v === "" ? undefined : check?.(v));
  return (
    <fieldset class="inspector__list">
      <legend>{legend}</legend>
      {hint ? <small class="field__hint">{hint}</small> : null}
      {values.map((value, at) => (
        // The value keys the row: an entry that moves keeps its own field.
        <div key={value} class="inspector__list-row">
          <TextField label={`${noun.charAt(0).toUpperCase()}${noun.slice(1)} ${at + 1}`} value={value} required check={checked(at)} commit={(v) => commit(values.map((old, i) => (i === at ? v : old)))} />
          {isOrdered ? (
            <button type="button" class="button button--small" aria-label={`Move ${value} up`} disabled={at === 0} onClick={() => commit(values.flatMap((v, i) => (i === at - 1 ? [value, v] : i === at ? [] : [v])))}>
              ↑
            </button>
          ) : null}
          <button type="button" class="button button--small" aria-label={`Remove ${value}`} onClick={() => commit(values.filter((_v, i) => i !== at))}>
            Remove
          </button>
        </div>
      ))}
      <AddField label={`Add ${noun}`} placeholder={placeholder} check={checked(-1)} add={(v) => commit([...values, v])} />
    </fieldset>
  );
}

/** Which folds are open. They stay as they were left when another region or screen is selected. */
const openFolds = signal<ReadonlySet<string>>(new Set());

/** Fold is a section that stays folded until it is wanted. */
export function Fold({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <details
      class="inspector__fold"
      open={openFolds.value.has(label)}
      onToggle={(e) => {
        const isOpen = e.currentTarget.open;
        if (isOpen === openFolds.peek().has(label)) return;
        const next = new Set(openFolds.peek());
        if (isOpen) next.add(label);
        else next.delete(label);
        openFolds.value = next;
      }}
    >
      <summary>{label}</summary>
      {children}
    </details>
  );
}

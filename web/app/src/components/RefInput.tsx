// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A line of a flow's text with @ completion: typing @ offers the screens,
// and # after one its regions, as the Source view's editor does (both ask
// flows/refs.ts, which asks core's own pattern). A plain text field that
// wraps and grows, with a list under it: the field keeps the focus and
// names the choice it is on (aria-activedescendant).

import type { TargetedKeyboardEvent } from "preact";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Screen } from "@c65llc/starboard-core";

import { refChoices, refContext } from "../flows/refs.ts";
import type { RefChoice, RefSyntax } from "../flows/refs.ts";

interface Props {
  label: string;
  value: string;
  screens: ReadonlyMap<string, Screen>;
  syntax: RefSyntax;
  placeholder?: string | undefined;
  /** What is wrong with the value, shown under it. */
  problem?: string | undefined;
  onInput(value: string): void;
}

/** The most choices shown at once: typing on narrows them. */
const MAX_CHOICES = 8;

/** squeezed is text as the file keeps it: on one line, single spaces. */
const squeezed = (text: string) => text.trim().replace(/\s+/g, " ");

interface Offer {
  from: number;
  to: number;
  choices: RefChoice[];
  at: number;
}

export function RefInput({ label, value, screens, syntax, placeholder, problem, onInput }: Props) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  // What is being typed, while the field has focus: a save writes the text
  // without the space just typed, which must not vanish under the cursor.
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed !== null && squeezed(typed) === squeezed(value) ? typed : value;
  const cursor = useRef<number | null>(null);

  /** fit makes the field as tall as its text. */
  const fit = () => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  };
  // Narrower or wider, the text wraps elsewhere; the height it is given does not count as a change.
  useEffect(() => {
    const el = field.current;
    if (!el || typeof ResizeObserver !== "function") return;
    let width = 0;
    const seen = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    if (cursor.current !== null) {
      el.setSelectionRange(cursor.current, cursor.current);
      cursor.current = null;
    }
    fit();
  }, [shown]);

  const put = (text: string) => {
    setTyped(text);
    onInput(text);
  };
  const look = (el: HTMLTextAreaElement) => {
    const at = el.selectionStart;
    const ctx = el.selectionEnd === at ? refContext(el.value.slice(0, at), 0, syntax) : null;
    if (!ctx) return setOffer(null);
    const wanted = ctx.typed.toLowerCase();
    const match = (c: RefChoice) => c.label.toLowerCase().includes(wanted) || c.detail.toLowerCase().includes(wanted);
    const starts = (c: RefChoice) => Number(!c.label.toLowerCase().startsWith(wanted));
    const choices = refChoices(screens.values(), ctx).filter((c) => match(c) && c.label !== ctx.typed).sort((a, b) => starts(a) - starts(b)).slice(0, MAX_CHOICES);
    setOffer(choices.length > 0 ? { from: ctx.from, to: at, choices, at: 0 } : null);
  };
  const take = (choice: RefChoice | undefined) => {
    if (!offer || !choice) return;
    const text = shown.slice(0, offer.from) + choice.label + shown.slice(offer.to);
    cursor.current = offer.from + choice.label.length;
    setOffer(null);
    put(text);
  };
  const onKeyDown = (e: TargetedKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.isComposing) return;
    if (offer) {
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (step !== 0) {
        e.preventDefault();
        setOffer({ ...offer, at: (offer.at + step + offer.choices.length) % offer.choices.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        take(offer.choices[offer.at]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOffer(null);
        return;
      }
    }
    // A step is one line: Enter has nothing to add to it.
    if (e.key === "Enter") e.preventDefault();
  };
  // The choices go when the text does not hold what they were for any more.
  useEffect(() => {
    if (offer && offer.to > shown.length) setOffer(null);
  }, [offer, shown]);

  return (
    <div class={`ref-input${problem ? " ref-input--invalid" : ""}`}>
      <textarea
        ref={field}
        rows={1}
        aria-label={label}
        aria-autocomplete="list"
        aria-controls={offer ? `${id}-choices` : undefined}
        aria-activedescendant={offer ? `${id}-choice-${offer.at}` : undefined}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-problem` : undefined}
        value={shown}
        placeholder={placeholder}
        onInput={(e) => {
          const text = e.currentTarget.value.replace(/\s*\n\s*/g, " ");
          put(text);
          look(e.currentTarget);
        }}
        onKeyDown={onKeyDown}
        onClick={(e) => look(e.currentTarget)}
        onBlur={() => {
          setOffer(null);
          setTyped(null);
        }}
      />
      {offer ? (
        <ul id={`${id}-choices`} class="ref-input__choices" role="listbox" aria-label="Screens and regions">
          {offer.choices.map((c, i) => (
            <li
              key={c.label}
              id={`${id}-choice-${i}`}
              role="option"
              aria-selected={i === offer.at}
              // Pressing one would take the focus, and the list with it.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => take(c)}
            >
              <span>{c.label}</span>
              {c.detail ? <small>{c.detail}</small> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {problem ? (
        <small id={`${id}-problem`} class="field__problem" role="alert">
          {problem}
        </small>
      ) : null}
    </div>
  );
}

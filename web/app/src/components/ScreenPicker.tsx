// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen picker, at the start of the screen editor's subbar: the
// screen showing, and a popover (Mod+P) that lists every screen grouped by
// area, filtered as typed (its ID or title, or status:proposed), with New
// screen… under the list. It is the combobox pattern: focus stays in the
// field, Up and Down move the active option, Enter opens it (its own
// #/screens/<id> link, so deep links stay what they were), Escape closes
// and gives focus back. The gallery stays the place to browse screens.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Screen } from "@c65llc/starboard-core";

import { navigate } from "../router.ts";
import { newScreenOpen, pickerOpen } from "../screens/editor.ts";
import { listRows, proposedAnywhere } from "../screens/logic.ts";
import { Icon } from "./icons.tsx";

interface Props {
  screens: Screen[];
  current: Screen | undefined;
  /** IDs of the screens with lint errors. */
  withErrors: ReadonlySet<string>;
  /** New screen… is offered (the registry parses). */
  canAdd: boolean;
}

const optionId = (id: string) => `screen-pick-${id.replace(/[^a-z0-9-]/gi, "_")}`;

export function ScreenPicker({ screens, current, withErrors, canAdd }: Props) {
  const open = pickerOpen.value;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | undefined>(undefined);
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => listRows(screens, query), [screens, query]);
  const shown = useMemo(() => rows.flatMap((r) => (r.kind === "screen" ? [r.screen] : [])), [rows]);
  const activeId = shown.some((s) => s.id === active) ? active : shown[0]?.id;

  // A layout effect, so the field has focus as soon as the popover is drawn:
  // an Escape typed right after Mod+P reaches the field, not the button.
  useLayoutEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(current?.id);
    field.current?.focus();
    const outside = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) pickerOpen.value = false;
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  // The active option stays in view as the arrows move it.
  useEffect(() => {
    if (open && activeId !== undefined) document.getElementById(optionId(activeId))?.scrollIntoView({ block: "nearest" });
  }, [open, activeId]);

  const close = (refocus: boolean) => {
    pickerOpen.value = false;
    if (refocus) setTimeout(() => button.current?.focus(), 0);
  };
  const go = (s: Screen) => {
    close(false);
    navigate({ name: "screens", screen: s.id });
    setTimeout(() => button.current?.focus(), 0);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const at = shown.findIndex((s) => s.id === activeId);
    let handled = true;
    if (e.key === "ArrowDown") setActive(shown[Math.min(shown.length - 1, at + 1)]?.id);
    else if (e.key === "ArrowUp") setActive(shown[Math.max(0, at - 1)]?.id);
    else if (e.key === "PageDown") setActive(shown[Math.min(shown.length - 1, at + 10)]?.id);
    else if (e.key === "PageUp") setActive(shown[Math.max(0, at - 10)]?.id);
    else if (e.key === "Enter") {
      const s = shown[at];
      if (s) go(s);
    } else if (e.key === "Escape") close(true);
    else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const label = current ? current.id : "No screen";
  return (
    <div class="screen-picker">
      <button
        ref={button}
        type="button"
        class="screen-picker__button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+P Meta+P"
        title="Go to screen (⌘P)"
        onClick={() => (pickerOpen.value = !open)}
      >
        <span class="visually-hidden">Screen: </span>
        <span class="screen-picker__id">{label}</span>
        {current && current.title && current.title !== current.id ? <span class="screen-picker__title">{current.title}</span> : null}
        <Icon name="chev" class="icon--small" />
      </button>
      {open ? (
        <div
          ref={pop}
          class="screen-picker__pop"
          role="dialog"
          aria-label="Go to screen"
          onFocusOut={(e) => {
            const to = e.relatedTarget as Node | null;
            if (to && !pop.current?.contains(to) && !button.current?.contains(to)) pickerOpen.value = false;
          }}
        >
          <input
            ref={field}
            class="screen-picker__field"
            type="text"
            role="combobox"
            aria-label="Go to screen"
            aria-expanded="true"
            aria-controls="screen-pick-list"
            aria-autocomplete="list"
            aria-activedescendant={activeId !== undefined ? optionId(activeId) : undefined}
            placeholder="Screen ID or title, or status:proposed"
            autocomplete="off"
            spellcheck={false}
            value={query}
            onInput={(e) => {
              setQuery(e.currentTarget.value);
              setActive(undefined);
            }}
            onKeyDown={onKeyDown}
          />
          <p class="visually-hidden" role="status">
            {query ? `${shown.length} screen${shown.length === 1 ? "" : "s"} match` : ""}
          </p>
          <div class="screen-picker__list" id="screen-pick-list" role="listbox" aria-label="Screens">
            {shown.length === 0 ? <p class="screen-picker__empty">{screens.length === 0 ? "No screens yet." : "No screens match."}</p> : null}
            {groups(rows).map(({ area, items }) => (
              <div key={area} role="group" aria-labelledby={`screen-pick-area-${area}`}>
                <div class="screen-picker__area" id={`screen-pick-area-${area}`} role="presentation">
                  {area}
                </div>
                {items.map((s) => {
                  const badge = withErrors.has(s.id) ? "error" : proposedAnywhere(s) ? "proposed" : "";
                  return (
                    <div
                      key={s.id}
                      id={optionId(s.id)}
                      role="option"
                      class={`screen-picker__option${badge ? ` screen-picker__option--${badge}` : ""}`}
                      aria-selected={s.id === activeId ? "true" : "false"}
                      aria-current={s.id === current?.id ? "page" : undefined}
                      onPointerDown={(e) => e.preventDefault()}
                      onPointerMove={() => setActive(s.id)}
                      onClick={() => go(s)}
                    >
                      <span class="screen-picker__opt-id">{s.id}</span>
                      {s.title && s.title !== s.id ? <span class="screen-picker__opt-title">{s.title}</span> : null}
                      {badge ? <span class="screen-picker__badge">{badge}</span> : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {canAdd ? (
            <div class="screen-picker__foot">
              <button
                type="button"
                class="button button--plain button--small"
                // Keep the field focused until click; WebKit can otherwise dismiss the popover on press.
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  // Focus goes to the picker's button first: the dialog gives it back there.
                  button.current?.focus();
                  close(false);
                  newScreenOpen.value = true;
                }}
              >
                New screen…
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** groups is listRows' rows as one run of screens per area. */
function groups(rows: ReturnType<typeof listRows>): { area: string; items: Screen[] }[] {
  const out: { area: string; items: Screen[] }[] = [];
  for (const r of rows) {
    if (r.kind === "area") out.push({ area: r.area, items: [] });
    else out[out.length - 1]?.items.push(r.screen);
  }
  return out;
}

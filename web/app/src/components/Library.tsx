// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen editor's sidebar: a library of what can go on a screen. A
// search field (Mod+F from the editor; Escape clears it) over a tree of
// collapsible sections: the project's widgets, those linked to the design
// system's tokens (Airframe) apart, and the region kinds, grouped. Each
// item is a treeitem with a picture of its regions: a project widget's is
// core's own drawing of it (renderWidget, in the wireframe theme), a kind's,
// or a widget's core could not draw, a glyph. The tree is one Tab stop,
// with Up, Down, Home and End between the rows, Right and Left to open and
// close a section. Enter or a double-click adds the item where "+ Region"
// adds a region; pressing and dragging it onto the canvas hands the drag to
// the canvas (canvasPort), which shows where it would land among the
// regions (layouts are flow trees: before, after or inside a region, never
// at a point) and adds it there. The canvas's live region says what was
// added. What is offered is screens/library.ts's.

import { signal } from "@preact/signals";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { Files, Widget } from "@c65llc/starboard-core";

import { getCore } from "../core.ts";
import { CONFIG_FILE } from "../host/host.ts";
import { canvasPort } from "../screens/editor.ts";
import { canLinkWidgetTokens, filterLibrary, librarySections, NO_WIDGETS_NOTE, NO_WIDGETS_NOTE_WITH_NEW, sectionCount } from "../screens/library.ts";
import type { LibraryItem, LibrarySection } from "../screens/library.ts";
import { createWidgetThumbs, thumbSrc, widgetThumbKeys } from "../screens/widget-thumbs.ts";
import type { WidgetThumbs } from "../screens/widget-thumbs.ts";
import { wireframeTheme } from "../state/theme.ts";
import { Icon } from "./icons.tsx";
import { RegionGlyph } from "./RegionGlyph.tsx";
import { NewWidget } from "./NewWidget.tsx";
import { LinkWidgetTokens } from "./LinkWidgetTokens.tsx";
import { DRAG_PX } from "./useMove.ts";

/** The search field's id: Mod+F in the editor focuses it. */
export const LIBRARY_SEARCH = "library-search";

/** The sections and groups closed, by id ("widgets", "regions/layout"); kept while the app is open. */
const closed = signal<ReadonlySet<string>>(new Set());

let thumbCache: WidgetThumbs | undefined;

/** widgetThumbs is the app's one cache of widget thumbnails, kept while the app is open. */
function widgetThumbs(): WidgetThumbs {
  thumbCache ??= createWidgetThumbs(getCore());
  return thumbCache;
}

/** focusLibrarySearch puts focus in the library's search field and selects its text: false when there is none. */
export function focusLibrarySearch(): boolean {
  const el = document.getElementById(LIBRARY_SEARCH);
  if (!(el instanceof HTMLInputElement)) return false;
  el.focus();
  el.select();
  return true;
}

/**
 * revealRow scrolls the library's tree, and only it, so row sits inside it
 * clear of its edges by the tree's scroll-padding. Focus's own scroll is
 * left out: WebKit's does not move a row that is partly in view, nor heed
 * scroll-padding, so a row stepped to with Down ends half under the edge.
 */
function revealRow(row: HTMLElement): void {
  const tree = row.closest<HTMLElement>(".library__tree");
  if (!tree) return;
  const style = getComputedStyle(tree);
  const padTop = parseFloat(style.scrollPaddingTop) || 0;
  const padBottom = parseFloat(style.scrollPaddingBottom) || 0;
  const box = tree.getBoundingClientRect();
  const top = row.getBoundingClientRect().top - box.top - tree.clientTop + tree.scrollTop;
  const bottom = top + row.getBoundingClientRect().height;
  // Rounded outwards: WebKit keeps scrollTop whole, and rows can be a fraction of a pixel tall.
  if (top - padTop < tree.scrollTop) tree.scrollTop = Math.floor(top - padTop);
  else if (bottom + padBottom > tree.scrollTop + tree.clientHeight) tree.scrollTop = Math.ceil(bottom + padBottom - tree.clientHeight);
}

type Row =
  | { type: "section"; id: string; label: string; count: number; open: boolean; level: 1 }
  | { type: "group"; id: string; label: string; count: number; open: boolean; level: 2 }
  | { type: "item"; id: string; item: LibraryItem; level: 2 | 3 };

/** rowsOf is the tree's rows as they show, in order: a closed section's or group's rows are not among them. */
function rowsOf(sections: LibrarySection[], searching: boolean, shut: ReadonlySet<string>): Row[] {
  const out: Row[] = [];
  for (const s of sections) {
    if (searching && sectionCount(s) === 0) continue;
    const open = searching || !shut.has(s.id);
    out.push({ type: "section", id: s.id, label: s.label, count: sectionCount(s), open, level: 1 });
    if (!open) continue;
    const flat = s.groups.length === 1 && s.id === "widgets";
    for (const g of s.groups) {
      const gid = `${s.id}/${g.id}`;
      if (flat) {
        for (const item of g.items) out.push({ type: "item", id: item.key, item, level: 2 });
        continue;
      }
      const gopen = searching || !shut.has(gid);
      out.push({ type: "group", id: gid, label: g.label, count: g.items.length, open: gopen, level: 2 });
      if (gopen) for (const item of g.items) out.push({ type: "item", id: item.key, item, level: 3 });
    }
  }
  return out;
}

const rowId = (id: string) => `library-row-${id.replace(/[^a-z0-9-]/gi, "_")}`;

interface Props {
  /** Opens or inspects the selected reusable definition without placing it. */
  editWidget?(widget: string): void;
  kinds: string[];
  widgets: Widget[];
  /** The linked design system's token contract, as text, when one is linked and read. */
  contract?: string | undefined;
  /** The project's files, for core to draw each widget's thumbnail from; without them every item shows its glyph. */
  files?: Files | undefined;
  /** The linked design contract's hash (DesignInfo.hash), when a design is linked: a new contract redraws the thumbnails. */
  contractHash?: string | undefined;
  /** The view's own keys (undo and redo), which do not reach it through the sidebar. */
  onViewKeys?: ((e: KeyboardEvent) => void) | undefined;
}

export function Library({ editWidget, kinds, widgets, contract, files, contractHash, onViewKeys }: Props) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | undefined>(undefined);
  const [said, setSaid] = useState("");
  const [ghost, setGhost] = useState<{ name: string; x: number; y: number } | null>(null);
  const all = useMemo(() => librarySections({ kinds, widgets }, contract), [kinds, widgets, contract]);
  const sections = useMemo(() => filterLibrary(all, query), [all, query]);
  const searching = query.trim() !== "";
  const shut = closed.value;
  const rows = useMemo(() => rowsOf(sections, searching, shut), [sections, searching, shut]);
  const matches = sections.reduce((n, s) => n + sectionCount(s), 0);
  const current = rows.find((r) => r.id === active) ?? rows.find((r) => r.type === "item") ?? rows[0];
  const selectedWidget = current?.type === "item" ? widgets.find(widget => widget.id === current.item.place.widget) : undefined;
  const port = canvasPort.value;

  // Each widget's thumbnail key; themeKey stands for the theme: it changes when, and only when, the theme does.
  const themeKey = wireframeTheme.key.value;
  const configText = files?.[CONFIG_FILE] ?? "";
  const thumbKeys = useMemo(
    () => widgetThumbKeys(widgets, configText, wireframeTheme.theme.peek(), contractHash),
    [widgets, configText, themeKey, contractHash],
  );
  useEffect(() => {
    if (!files) return;
    const thumbs = widgetThumbs();
    thumbs.prune(new Set(thumbKeys.values()));
    for (const [id, key] of thumbKeys) thumbs.want(key, id, files, wireframeTheme.theme.peek());
  }, [files, thumbKeys]);
  // Read so a thumbnail landing draws the rows again.
  void widgetThumbs().version.value;
  const thumbOf = (item: LibraryItem) => {
    const key = item.place.widget !== undefined && files ? thumbKeys.get(item.place.widget) : undefined;
    return key === undefined ? undefined : thumbSrc(widgetThumbs().get(key));
  };

  const focusRow = (id: string) => {
    setActive(id);
    const row = document.getElementById(rowId(id));
    if (!row) return;
    row.focus({ preventScroll: true });
    revealRow(row);
  };
  const toggle = (id: string, open?: boolean) => {
    const next = new Set(closed.value);
    const isOpen = !next.has(id);
    if ((open ?? !isOpen) === true) next.delete(id);
    else next.add(id);
    closed.value = next;
  };
  const add = (item: LibraryItem) => {
    const p = canvasPort.peek();
    if (!p) {
      setSaid(`Can't add ${item.name}: show a layout tab (a form factor) to add to its canvas.`);
      return;
    }
    setSaid("");
    if (!p.add(item.place)) setSaid(`Can't add ${item.name} now: finish the label edit or move first.`);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !current) return;
    const at = rows.indexOf(current);
    const parentOf = (i: number) => {
      const level = rows[i]?.level ?? 1;
      for (let j = i - 1; j >= 0; j--) if ((rows[j]?.level ?? 1) < level) return rows[j];
      return undefined;
    };
    let handled = true;
    if (e.key === "ArrowDown") {
      const next = rows[Math.min(rows.length - 1, at + 1)];
      if (next) focusRow(next.id);
    } else if (e.key === "ArrowUp") {
      const prev = rows[Math.max(0, at - 1)];
      if (prev) focusRow(prev.id);
    } else if (e.key === "Home") {
      if (rows[0]) focusRow(rows[0].id);
    } else if (e.key === "End") {
      const last = rows[rows.length - 1];
      if (last) focusRow(last.id);
    } else if (e.key === "ArrowRight") {
      if (current.type !== "item") {
        if (!current.open && !searching) toggle(current.id, true);
        else {
          const next = rows[at + 1];
          if (next) focusRow(next.id);
        }
      }
    } else if (e.key === "ArrowLeft") {
      if (current.type !== "item" && current.open && !searching) toggle(current.id, false);
      else {
        const parent = parentOf(at);
        if (parent) focusRow(parent.id);
      }
    } else if (e.key === "Enter" || e.key === " ") {
      if (current.type === "item") add(current.item);
      else if (!searching) toggle(current.id);
    } else handled = false;
    if (handled) e.preventDefault();
  };

  /** press hands a press on an item to the canvas as a drag, and shows the item beside the pointer while it is one. */
  const press = (item: LibraryItem, e: PointerEvent) => {
    setActive(item.key);
    const p = canvasPort.peek();
    if (e.button !== 0 || !e.isPrimary || !p) return;
    p.drag(item.place, e);
    const x0 = e.clientX;
    const y0 = e.clientY;
    let dragging = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) <= DRAG_PX) return;
      dragging = true;
      setGhost({ name: item.name, x: ev.clientX, y: ev.clientY });
    };
    const end = (ev: Event) => {
      if (ev instanceof PointerEvent && ev.pointerId !== e.pointerId) return;
      if (ev instanceof KeyboardEvent && ev.key !== "Escape") return;
      setGhost(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      window.removeEventListener("keydown", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    window.addEventListener("keydown", end);
  };

  /** place is where a row sits among its siblings, for a flat tree's aria-setsize and aria-posinset. */
  const place = (i: number) => {
    const level = rows[i]?.level ?? 1;
    let first = i;
    while (first > 0 && (rows[first - 1]?.level ?? 0) >= level) first--;
    let last = i;
    while (last < rows.length - 1 && (rows[last + 1]?.level ?? 0) >= level) last++;
    const siblings = rows.slice(first, last + 1).filter((r) => r.level === level);
    return { "aria-setsize": siblings.length, "aria-posinset": siblings.indexOf(rows[i] as Row) + 1 };
  };

  const itemRow = (row: Extract<Row, { type: "item" }>, i: number) => {
    const { item } = row;
    const isActive = current?.id === row.id;
    const detail = item.place.widget !== undefined ? `${item.regions} region${item.regions === 1 ? "" : "s"}` : "";
    const thumb = thumbOf(item);
    const desc = [item.title && item.title !== item.name ? item.title : "", detail, item.place.widget === undefined ? item.description : ""].filter(Boolean).join(" · ");
    return (
      <li
        key={row.id}
        id={rowId(row.id)}
        role="treeitem"
        class={`library__row library__row--item library__row--l${row.level}`}
        aria-level={row.level}
        {...place(i)}
        aria-selected={isActive ? "true" : "false"}
        aria-disabled={port || (editWidget && item.place.widget !== undefined) ? undefined : "true"}
        aria-describedby={`${rowId(row.id)}-desc`}
        tabIndex={isActive ? 0 : -1}
        data-key={item.key}
        title={item.description || undefined}
        onFocus={() => setActive(row.id)}
        onPointerDown={(e) => press(item, e)}
        onDblClick={() => add(item)}
      >
        {thumb ? <img class="library__thumb" src={thumb} alt="" aria-hidden="true" draggable={false} /> : <RegionGlyph region={item.preview} />}
        <span class="library__text">
          <span class="library__name">
            {item.name}
            {item.place.widget !== undefined ? <span class="visually-hidden"> widget</span> : null}
          </span>
          {/* Said as the item's description, not its name, which is what is shown first. */}
          <small id={`${rowId(row.id)}-desc`} class="library__desc" aria-hidden="true">
            {desc}
          </small>
        </span>
        {/* Under the Airframe group a badge on every row would say it again: there it is said, not shown. */}
        {item.badge === "Airframe" ? <span class="visually-hidden"> Airframe</span> : item.badge ? <span class="library__badge">{item.badge}</span> : null}
      </li>
    );
  };

  const branchRow = (row: Extract<Row, { type: "section" | "group" }>, i: number) => {
    const isActive = current?.id === row.id;
    return (
      <li
        key={row.id}
        id={rowId(row.id)}
        role="treeitem"
        class={`library__row library__row--${row.type}`}
        aria-level={row.level}
        {...place(i)}
        aria-expanded={row.open ? "true" : "false"}
        tabIndex={isActive ? 0 : -1}
        onFocus={() => setActive(row.id)}
        onClick={() => {
          focusRow(row.id);
          if (!searching) toggle(row.id);
        }}
      >
        <Icon name="chev" class={`icon--small library__chev${row.open ? " library__chev--open" : ""}`} />
        <span class="library__label">{row.label}</span>
        <span class="library__count">{row.count}</span>
      </li>
    );
  };

  const rawNote = sections.find((s) => s.id === "widgets")?.note ?? "";
  // Where New widget shows, the note points to it rather than to screens.yaml.
  const note = editWidget && rawNote === NO_WIDGETS_NOTE ? NO_WIDGETS_NOTE_WITH_NEW : rawNote;
  return (
    <section class="library" aria-label="Library" onKeyDown={onViewKeys}>
      <div class="library__search">
        <label class="visually-hidden" for={LIBRARY_SEARCH}>
          Search library
        </label>
        <input
          id={LIBRARY_SEARCH}
          type="search"
          value={query}
          placeholder="Search"
          autocomplete="off"
          spellcheck={false}
          aria-controls="library-tree"
          aria-keyshortcuts="Control+F Meta+F"
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query !== "") {
              e.preventDefault();
              e.stopPropagation();
              setQuery("");
            } else if (e.key === "ArrowDown") {
              const first = rows.find((r) => r.type === "item") ?? rows[0];
              if (first) {
                e.preventDefault();
                focusRow(first.id);
              }
            } else if (e.key === "Enter") {
              const first = rows.find((r) => r.type === "item");
              if (first && first.type === "item" && searching) {
                e.preventDefault();
                add(first.item);
              }
            }
          }}
        />
      </div>
      {editWidget ? <NewWidget /> : null}
      <p class="visually-hidden" role="status">
        {said || (searching ? `${matches} item${matches === 1 ? "" : "s"} match` : "")}
      </p>
      {rows.length === 0 || (searching && matches === 0) ? (
        <p class="library__empty">{searching ? "Nothing in the library matches." : "Nothing to add."}</p>
      ) : (
        // A flat tree: each row says its level and place, so a row's name is its own text alone.
        <ul id="library-tree" class="library__tree" role="tree" aria-label="Library" onKeyDown={onKeyDown}>
          {rows.map((r, i) => (r.type === "item" ? itemRow(r, i) : branchRow(r, i)))}
        </ul>
      )}
      {editWidget && selectedWidget ? <button type="button" class="button button--small" onClick={() => editWidget(selectedWidget.id)}>{selectedWidget.base ? "Inspect" : "Edit"} {selectedWidget.id} definition</button> : null}
      {selectedWidget && canLinkWidgetTokens(selectedWidget, contract) ? <LinkWidgetTokens widget={selectedWidget.id} /> : null}
      {note ? <p class="library__note">{note}</p> : null}
      <p class="library__hint">{port ? "Drag onto the canvas, or press Enter to add after the selection." : "Show a layout tab to add to its canvas."}</p>
      {ghost ? (
        <div class="library__ghost" aria-hidden="true" style={{ left: `${ghost.x + 12}px`, top: `${ghost.y + 8}px` }}>
          {ghost.name}
        </div>
      ) : null}
    </section>
  );
}

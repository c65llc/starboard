// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The screen editor's component library (components/Library.tsx): what can
// be placed on a screen, sorted into sections, and the search that filters
// it. Widgets are the project's own region trees (screens.yaml widgets:),
// those linked to the design system's tokens (the Airframe round trip:
// airframe widget declare, airframe build, starboard widget link) apart
// from the rest, and then the read-only widgets of the base starboard.yaml
// extends, in a group of their own; regions are the registry's kinds, grouped here and
// nowhere else. Nothing here draws or edits: it is pure, so it is tested
// on its own.

import type { Region, Widget } from "@c65llc/starboard-core";

/** What a library item places: a region of a kind, or an instance of a widget (whose root has kind). */
export interface Placeable {
  kind: string;
  widget?: string | undefined;
}

/** One thing in the library. */
export interface LibraryItem {
  /** Unique in the library: "kind:<kind>" or "widget:<id>". */
  key: string;
  /** What is placed. */
  place: Placeable;
  /** As shown: the kind, or the widget's ID. */
  name: string;
  /** The widget's title, or "" for a kind. */
  title: string;
  /** One sentence on what it is: the kind's, or the widget's purpose. */
  description: string;
  /** Where it comes from: Built-in, Project, Airframe, or Base (the extended base's, read-only). */
  source: "Built-in" | "Project" | "Airframe" | "Base";
  /** A short badge beside the name, or "". */
  badge: string;
  /** A widget's regions, counted with those of the widgets it holds; 1 for a kind. */
  regions: number;
  /** A widget's root region, for its preview; a kind's stand-in for one. */
  preview: Region;
}

/** A labelled run of items inside a section. */
export interface LibraryGroup {
  id: string;
  label: string;
  items: LibraryItem[];
}

/** A collapsible section of the library. */
export interface LibrarySection {
  id: "widgets" | "regions";
  label: string;
  groups: LibraryGroup[];
  /** Said under the groups: what the design system declared that cannot be placed, or "". */
  note: string;
}

/**
 * The built-in kinds, grouped, each with what it is (the reference's first
 * sentence, docs/reference/screens-yaml.md#kinds). A kind the registry has
 * and this table does not goes under Other, so a new kind still shows.
 */
export const KIND_GROUPS: readonly { id: string; label: string; kinds: readonly (readonly [string, string])[] }[] = [
  {
    id: "layout",
    label: "Layout",
    kinds: [
      ["column", "A container that stacks its children top to bottom."],
      ["row", "A container that sets its children side by side."],
      ["section", "A container that groups related regions under one name."],
      ["bar", "A toolbar or app bar: its children side by side."],
      ["grid", "A grid of cells, in rows and columns."],
      ["wrap", "Children side by side, wrapping onto new lines."],
      ["split", "Two or more panes side by side, divided."],
      ["sidebar", "A side pane beside the main content."],
      ["scroll", "A region that scrolls its children."],
      ["carousel", "Children one after another, scrolled sideways."],
      ["overlay", "Children layered on top of one another."],
      ["freeform", "Children placed at positions of their own."],
      ["footer", "The bottom of a screen or section."],
      ["spacer", "Empty space between regions."],
      ["divider", "A line between regions."],
    ],
  },
  {
    id: "navigation",
    label: "Navigation",
    kinds: [
      ["tabs", "A tab bar: its items side by side."],
      ["nav", "A sidebar: its items stacked top to bottom."],
      ["menu", "A menu, or a set of choices such as a picker."],
      ["tab-group", "Tabs with the content of the chosen one."],
      ["accordion", "Sections that open and close, one or more at a time."],
      ["disclosure", "One section that opens and closes."],
    ],
  },
  {
    id: "content",
    label: "Content",
    kinds: [
      ["header", "A heading or title."],
      ["text", "A line or paragraph of text."],
      ["list", "A list of rows, each drawn as its item."],
      ["card", "One card: a self-contained summary, often a list's item."],
      ["media", "An image or video."],
      ["map", "A map."],
      ["banner", "A message across the screen, such as a warning or a notice."],
      ["popover", "Content shown over the screen, near what opened it."],
    ],
  },
  {
    id: "controls",
    label: "Controls",
    kinds: [
      ["form", "A form, drawn as one box, when its fields need no names of their own."],
      ["field", "One input: a text field, a picker or a toggle."],
      ["action", "A button or link."],
      ["primary-action", "The screen's main action."],
    ],
  },
];

/** stub is a region of kind with nothing else, a kind's preview. */
function stub(kind: string): Region {
  return {
    name: "", kind, label: "", to: "", requires: "", status: "", platformNote: "", width: "",
    style: {}, widget: "", inWidget: "", set: {}, children: [], item: null, empty: null, items: [], path: "", line: 0,
  };
}

/** countRegions is how many regions r is, those inside it and a list's item included. */
export function countRegions(r: Region): number {
  return 1 + r.children.reduce((n, c) => n + countRegions(c), 0) + (r.item ? countRegions(r.item) : 0);
}

/**
 * declaredWidgets reads which widgets a token contract (an Airframe
 * tokens.json) declared tokens for: each token's widget. Text that is not
 * a contract declares none.
 */
export function declaredWidgets(contract: string | undefined): Set<string> {
  const out = new Set<string>();
  if (!contract) return out;
  try {
    const parsed: unknown = JSON.parse(contract);
    const tokens = (parsed as { tokens?: unknown } | null)?.tokens;
    if (!tokens || typeof tokens !== "object") return out;
    for (const t of Object.values(tokens as Record<string, unknown>)) {
      const w = (t as { widget?: unknown } | null)?.widget;
      if (typeof w === "string" && w !== "") out.add(w);
    }
  } catch {
    // Not JSON: lint's design-missing says so; the library just has no Airframe widgets to add.
  }
  return out;
}

/** widgetItem is a widget as the library shows it. */
function widgetItem(w: Widget, declared: ReadonlySet<string>): LibraryItem {
  const root = w.layout[0] ?? stub("section");
  if (w.base) {
    return {
      key: `widget:${w.id}`,
      place: { kind: root.kind, widget: w.id },
      name: w.id,
      title: w.title,
      description: `${w.purpose ? `${w.purpose} ` : ""}From base ${w.base}, which starboard.yaml extends: place it here, and change it in the base.`,
      source: "Base",
      badge: w.base,
      regions: w.layout.reduce((n, r) => n + countRegions(r), 0),
      preview: root,
    };
  }
  const linked = w.tokens !== "";
  const unlinked = !linked && declared.has(w.id);
  return {
    key: `widget:${w.id}`,
    place: { kind: root.kind, widget: w.id },
    name: w.id,
    title: w.title,
    description: unlinked
      ? `${w.purpose ? `${w.purpose} ` : ""}The design system declared tokens for it. Choose Link to Tokens to use them.`
      : w.purpose,
    source: linked ? "Airframe" : "Project",
    badge: linked ? "Airframe" : unlinked ? "Not linked" : "",
    regions: w.layout.reduce((n, r) => n + countRegions(r), 0),
    preview: root,
  };
}

/** True for an owned, unlinked widget with declarations in the loaded design contract. */
export function canLinkWidgetTokens(widget: Widget, contract?: string): boolean {
  return !widget.base && widget.tokens === "" && declaredWidgets(contract).has(widget.id);
}

/**
 * librarySections is everything the library offers: the project's widgets,
 * those linked to the design system's tokens first, then the extended
 * base's, grouped under its name, and the region kinds the registry has,
 * grouped by KIND_GROUPS. contract is the linked design
 * system's tokens.json, when the project links one and it was read.
 */
/** The Widgets note of a project with none, where the library cannot make one itself. */
export const NO_WIDGETS_NOTE = "No widgets yet: define one under widgets: in screens.yaml to reuse it here.";
/** The same note where the library shows New widget, which makes one without editing YAML. */
export const NO_WIDGETS_NOTE_WITH_NEW = "No widgets yet: New widget, above, makes one to reuse here.";

export function librarySections(model: { kinds: string[]; widgets: Widget[] }, contract?: string): LibrarySection[] {
  const declared = declaredWidgets(contract);
  const mine = model.widgets.filter((w) => !w.base);
  const linked = mine.filter((w) => w.tokens !== "").map((w) => widgetItem(w, declared));
  const own = mine.filter((w) => w.tokens === "").map((w) => widgetItem(w, declared));
  const base = model.widgets.filter((w) => w.base).map((w) => widgetItem(w, declared));
  const baseName = model.widgets.find((w) => w.base)?.base ?? "";
  const ids = new Set(model.widgets.map((w) => w.id));
  const elsewhere = [...declared].filter((id) => !ids.has(id)).sort();
  const widgets: LibrarySection = {
    id: "widgets",
    label: "Widgets",
    groups: [
      ...(linked.length > 0 ? [{ id: "airframe", label: "Airframe", items: linked }] : []),
      ...(own.length > 0
        ? [{ id: "project", label: linked.length > 0 || base.length > 0 ? "Project" : "Project widgets", items: own }]
        : []),
      ...(base.length > 0 ? [{ id: "base", label: `Base · ${baseName}`, items: base }] : []),
    ],
    note:
      elsewhere.length > 0
        ? `The design system also declares tokens for ${elsewhere.join(", ")}, with no widget in screens.yaml to place.`
        : model.widgets.length === 0
          ? NO_WIDGETS_NOTE
          : "",
  };
  const known = new Set(model.kinds);
  const grouped = new Set(KIND_GROUPS.flatMap((g) => g.kinds.map(([k]) => k)));
  const kindItem = (kind: string, description: string): LibraryItem => ({
    key: `kind:${kind}`,
    place: { kind },
    name: kind,
    title: "",
    description,
    source: "Built-in",
    badge: "",
    regions: 1,
    preview: stub(kind),
  });
  const other = model.kinds.filter((k) => !grouped.has(k));
  const regions: LibrarySection = {
    id: "regions",
    label: "Regions",
    groups: [
      ...KIND_GROUPS.map((g) => ({
        id: g.id,
        label: g.label,
        items: g.kinds.filter(([k]) => known.has(k)).map(([k, d]) => kindItem(k, d)),
      })),
      { id: "other", label: "Other", items: other.map((k) => kindItem(k, "")) },
    ].filter((g) => g.items.length > 0),
    note: "",
  };
  return [widgets, regions];
}

/** haystack is the text a query is matched against: name, title, kind, description, source and badge (a base widget's base name). */
const haystack = (item: LibraryItem) =>
  [item.name, item.title, item.place.kind, item.place.widget ? "widget" : "region kind", item.description, item.source, item.badge]
    .join(" \u0000 ")
    .toLowerCase();

/**
 * itemMatches says whether item answers query: every word of it, in any
 * order, somewhere in the item's name, title, kind, description or source
 * ("airframe", "built-in", "base", "widget").
 */
export function itemMatches(item: LibraryItem, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const text = haystack(item);
  return words.every((w) => text.includes(w));
}

/** filterLibrary keeps the items that match query, and the groups and sections that still hold one; a section's note goes with an empty query only. */
export function filterLibrary(sections: LibrarySection[], query: string): LibrarySection[] {
  if (query.trim() === "") return sections;
  return sections.map((s) => ({
    ...s,
    note: "",
    groups: s.groups.map((g) => ({ ...g, items: g.items.filter((i) => itemMatches(i, query)) })).filter((g) => g.items.length > 0),
  }));
}

/** sectionCount is how many items a section holds. */
export const sectionCount = (s: LibrarySection) => s.groups.reduce((n, g) => n + g.items.length, 0);

/** insertValue is the region an item adds, named name: an instance of its widget, or a region of its kind. */
export function insertValue(place: Placeable, name: string): { region: string; kind: string } | { region: string; widget: string } {
  return place.widget !== undefined ? { region: name, widget: place.widget } : { region: name, kind: place.kind };
}

/** placeName is what a placed item is called: its widget's ID, or its kind. */
export const placeName = (place: Placeable) => place.widget ?? place.kind;

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The library's widget thumbnails: each project widget drawn on its own by
// core (renderWidget), in the wireframe theme, cached by key. A key is the
// widget's ID and a hash of everything its drawing depends on: the config's
// text, every widget as the model has it (one can hold another), less line
// numbers, the theme and the design contract's hash. A widget core could not
// draw, or a call that failed, keeps its error, and the library shows the
// glyph instead (components/Library.tsx): a thumbnail is a nicety, never a
// reason for the library to fail. Only the newest want of a widget lands: a
// late answer for a key no longer wanted is dropped (prune).

import { signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Files, StarboardCore, Theme, Widget } from "@c65llc/starboard-core";

import { canonicalTheme, configHash } from "../gallery/thumbs.ts";

/** A drawn widget: core's SVG, or why it could not be drawn. */
export type WidgetThumb = { svg: string; error?: undefined } | { error: string; svg?: undefined };

/** Leaves every line number out: a line added above a widget moves it and changes nothing it draws. */
const noLines = (key: string, value: unknown) => (key === "line" && typeof value === "number" ? undefined : value);

/**
 * widgetThumbKeys is each widget's key, by ID, for the project whose config
 * text is config, drawn in theme (null: Neutral) with the design contract
 * whose hash is contractHash ("" or none when no design is linked).
 */
export function widgetThumbKeys(widgets: readonly Widget[], config: string, theme: Theme | null, contractHash = ""): Map<string, string> {
  const shared = configHash(JSON.stringify([config, widgets, canonicalTheme(theme), contractHash], noLines));
  return new Map(widgets.map((w) => [w.id, `${w.id}\u0000${shared}`]));
}

export interface WidgetThumbs {
  /** want asks core to draw widget under key from files in theme, unless key is drawn or being drawn. */
  want(key: string, widget: string, files: Files, theme: Theme | null): void;
  /** get is key's thumbnail once drawn, or why it could not be. */
  get(key: string): WidgetThumb | undefined;
  /** prune forgets every key but keep, and drops a late answer for one. */
  prune(keep: ReadonlySet<string>): void;
  /** Changes each time a thumbnail lands. */
  version: ReadonlySignal<number>;
}

export function createWidgetThumbs(core: Pick<StarboardCore, "renderWidget">): WidgetThumbs {
  const cache = new Map<string, WidgetThumb>();
  const drawing = new Set<string>();
  const version = signal(0);

  const land = (key: string, thumb: WidgetThumb) => {
    if (!drawing.delete(key)) return; // pruned while it was drawn
    cache.set(key, thumb);
    version.value++;
  };

  return {
    want(key, widget, files, theme) {
      if (cache.has(key) || drawing.has(key)) return;
      drawing.add(key);
      let call: Promise<string>;
      try {
        call = core.renderWidget(files, widget, theme ?? undefined);
      } catch (err) {
        call = Promise.reject(err instanceof Error ? err : new Error(String(err)));
      }
      call.then(
        (svg) => land(key, { svg }),
        (err: unknown) => land(key, { error: err instanceof Error ? err.message : String(err) }),
      );
    },
    get: (key) => cache.get(key),
    prune(keep) {
      for (const key of [...cache.keys()]) if (!keep.has(key)) cache.delete(key);
      for (const key of [...drawing]) if (!keep.has(key)) drawing.delete(key);
    },
    version,
  };
}

/**
 * thumbSrc is the image URL a library row shows for thumb: its SVG as a
 * data: URL (an image never runs script, so a label in it stays text), or
 * undefined while it is drawn or when it could not be, for the row to show
 * the glyph instead.
 */
export function thumbSrc(thumb: WidgetThumb | undefined): string | undefined {
  return thumb?.svg ? `data:image/svg+xml,${encodeURIComponent(thumb.svg)}` : undefined;
}

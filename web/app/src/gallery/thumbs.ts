// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The gallery's thumbnails: core's wireframes, cached by key and drawn in
// batches. A card near the viewport wants its key; the wants queued by then
// go to core as one renderMany a frame, at most THUMB_BATCH at a time and
// one call in flight, so the worker draws them and the main thread only
// files the results. A key is the screen's own entry, the text of
// starboard.yaml and the form factor (spec ruling 3): a changed screen
// redraws alone, a changed config redraws them all. When the model
// changes, sync evicts every key no card asks for any longer. A screen core
// could not draw keeps its error; a call that failed as a whole (the
// worker restarting, the editor's panel refusing) is shown as an error but
// not kept, so the next want of the key, or the next sync, asks again.

import { signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Files, RenderReq, RenderResult, Screen, StarboardCore } from "@c65llc/starboard-core";

/** The most wireframes one renderMany draws. */
export const THUMB_BATCH = 12;

/** A drawn thumbnail: core's SVG, or why the screen could not be drawn. */
export type Thumb = { svg: string; error?: undefined } | { error: string; svg?: undefined };

/**
 * thumbKey is what a thumbnail depends on: the screen's entry as the model
 * has it, the config's text and the form factor. The entry's line in
 * screens.yaml is left out: a screen above it growing moves it and changes
 * nothing it draws.
 */
export function thumbKey(screen: Screen, configText: string, formFactor: string): string {
  return JSON.stringify([formFactor, configText, { ...screen, line: 0 }]);
}

export interface Thumbs {
  /** want queues screen on formFactor under key, unless it is drawn, queued or being drawn. */
  want(key: string, screen: string, formFactor: string): void;
  /** get is key's thumbnail, once drawn, or the error of the call that failed to draw it. */
  get(key: string): Thumb | undefined;
  /** Changes each time results land. */
  version: ReadonlySignal<number>;
  /**
   * sync gives the files the next batches draw from and, when the model
   * changed, the keys still asked for: every other cached or queued key is
   * dropped, and a result that lands for one later is too. null keeps all.
   * Every key whose call failed, and that is still asked for, is asked for again.
   */
  sync(files: Files, keys: ReadonlySet<string> | null): void;
}

interface Options {
  /** Runs fn on the next frame: requestAnimationFrame, or a test's own. */
  schedule?: (fn: () => void) => void;
}

const defaultSchedule = (fn: () => void) => void requestAnimationFrame(() => fn());

export function createThumbs(core: Pick<StarboardCore, "renderMany">, { schedule = defaultSchedule }: Options = {}): Thumbs {
  const cache = new Map<string, Thumb>();
  /** The keys whose call failed as a whole: their error, and the request to make again. */
  const failed = new Map<string, { thumb: Thumb; req: RenderReq }>();
  const queue = new Map<string, RenderReq>();
  const drawing = new Set<string>();
  const version = signal(0);
  let files: Files = {};
  let live: ReadonlySet<string> | null = null;
  let scheduled = false;
  let busy = false;

  const later = () => {
    if (scheduled || busy || queue.size === 0) return;
    scheduled = true;
    schedule(flush);
  };

  const asked = (n: number) => {
    // Counted for the e2e perf spec, when it has put a counter there; the app never does.
    const g = globalThis as { __starboardThumbsAsked?: number };
    if (g.__starboardThumbsAsked !== undefined) g.__starboardThumbsAsked += n;
  };

  const land = (keys: string[], results: Thumb[]) => {
    keys.forEach((key, i) => {
      drawing.delete(key);
      const thumb = results[i];
      if (thumb && (live === null || live.has(key))) cache.set(key, thumb);
    });
    version.value++;
  };

  const fail = (batch: [string, RenderReq][], error: string) => {
    for (const [key, req] of batch) {
      drawing.delete(key);
      if (live === null || live.has(key)) failed.set(key, { thumb: { error }, req });
    }
    version.value++;
  };

  function flush(): void {
    scheduled = false;
    const batch = [...queue].slice(0, THUMB_BATCH);
    if (batch.length === 0) return;
    const keys = batch.map(([key]) => key);
    for (const key of keys) {
      queue.delete(key);
      drawing.add(key);
    }
    busy = true;
    asked(batch.length);
    core
      .renderMany(
        files,
        batch.map(([, req]) => req),
      )
      .then(
        (results: RenderResult[]) =>
          land(
            keys,
            batch.map(([, req], i) => {
              const r = results[i];
              if (!r) return { error: `core returned no drawing of ${req.screen}` };
              return r.error ? { error: r.error } : { svg: r.svg };
            }),
          ),
        (err: unknown) => fail(batch, err instanceof Error ? err.message : String(err)),
      )
      .finally(() => {
        busy = false;
        later();
      });
  }

  return {
    want(key, screen, formFactor) {
      if (cache.has(key) || queue.has(key) || drawing.has(key)) return;
      failed.delete(key);
      queue.set(key, { screen, formFactor });
      later();
    },
    get: (key) => cache.get(key) ?? failed.get(key)?.thumb,
    version,
    sync(next, keys) {
      files = next;
      if (keys !== null) {
        live = keys;
        for (const key of [...cache.keys()]) if (!keys.has(key)) cache.delete(key);
        for (const key of [...queue.keys()]) if (!keys.has(key)) queue.delete(key);
      }
      const retry = [...failed];
      failed.clear();
      for (const [key, { req }] of retry) if (live === null || live.has(key)) queue.set(key, req);
      later();
    },
  };
}

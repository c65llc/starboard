// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The gallery's thumbnails: core's wireframes, cached by key and drawn in
// batches. A card near the viewport wants its key; the wants queued by then
// go to core as one renderMany a frame, at most THUMB_BATCH at a time and
// one call in flight, so the worker draws them and the main thread only
// files the results. A key is the screen's own entry less its line numbers,
// a hash of starboard.yaml's text and the form factor (spec ruling 3): a
// changed screen redraws alone, a changed config redraws them all, as does
// a changed wireframe theme or design contract when the project links a
// design system (the key then also has both). When
// the model changes, sync evicts every key no card asks for any longer. A
// screen core could not draw keeps its error; a call that failed as a whole
// (the worker restarting, the editor's panel refusing) is shown as an error
// but not kept: the key is asked for again on its own after 1, 4 and 16 s
// (RETRY_DELAYS), then not until the next want of it or the next sync, so
// an idle card recovers from a passing failure and a lasting one never loops.

import { signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Files, RenderReq, RenderResult, Screen, StarboardCore, Theme } from "@c65llc/starboard-core";

/** The most wireframes one renderMany draws. */
export const THUMB_BATCH = 12;

/** How long a key whose call failed waits before each of its own retries, in ms. */
export const RETRY_DELAYS = [1_000, 4_000, 16_000];

/**
 * A drawn thumbnail: core's SVG, why core could not draw the screen (the
 * screen's own problem), or why the call failed as a whole (call: the worker
 * crashed or stopped replying), with whether a timed retry is still to come.
 */
export type Thumb =
  | { svg: string; error?: undefined; call?: undefined }
  | { error: string; svg?: undefined; call?: undefined }
  | { error: string; svg?: undefined; call: { retrying: boolean } };

/**
 * configHash is a short, stable stand-in for the config's text in every
 * key, worked out once per change of it rather than copied into each: a
 * 53-bit hash (cyrb53), not a cryptographic one, plus the text's length.
 */
export function configHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${text.length}:${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

/**
 * Leaves every line number out of a key: the screen's, its regions', nav
 * items' and edges'. Only a number: a platform or form factor named "line",
 * a key of status, files or layouts, stays.
 */
const noLines = (key: string, value: unknown) => (key === "line" && typeof value === "number" ? undefined : value);

const entries = new WeakMap<Screen, string>();
/**
 * entryText is a screen's entry as JSON less its line numbers, written out
 * once per entry (the model makes new ones, never changes one): writing out
 * hundreds again held the main thread on every change of theme.
 */
function entryText(screen: Screen): string {
  let text = entries.get(screen);
  if (text === undefined) {
    text = JSON.stringify(screen, noLines);
    entries.set(screen, text);
  }
  return text;
}

/**
 * thumbKey is what a thumbnail depends on: the screen's entry as the model
 * has it, the config (as configHash has it), the form factor and, with a
 * design linked (contractHash given, "" if unreadable), the theme (null:
 * Neutral) and that hash. Without one the key is what it always was. Every line
 * number in the entry is left out, at any depth: they are absolute lines in
 * screens.yaml, so a line added above moves them all and changes nothing
 * the screen draws.
 */
export function thumbKey(screen: Screen, config: string, formFactor: string, theme: Theme | null = null, contractHash?: string): string {
  // One JSON array, put together from its parts, as the entry's is already written.
  const parts = [JSON.stringify(formFactor), JSON.stringify(config), entryText(screen)];
  if (contractHash !== undefined) parts.push(JSON.stringify(canonicalTheme(theme)), JSON.stringify(contractHash));
  return `[${parts.join(",")}]`;
}

/**
 * canonicalTheme is a theme as one text whatever order its modes were made
 * in: the modes' JSON with the axes sorted, or "null" for no theme (Neutral).
 */
export function canonicalTheme(theme: Theme | null): string {
  if (!theme) return "null";
  const modes: Record<string, string> = {};
  for (const axis of Object.keys(theme.modes).sort()) modes[axis] = theme.modes[axis] as string;
  return JSON.stringify({ modes });
}

export interface Thumbs {
  /** want queues screen on formFactor under key, unless it is drawn, queued or being drawn. */
  want(key: string, screen: string, formFactor: string): void;
  /** get is key's thumbnail, once drawn, or the error of the call that failed to draw it. */
  get(key: string): Thumb | undefined;
  /** settled reports whether key is drawn, or core said why it could not be: nothing more to ask. A failed call is not. */
  settled(key: string): boolean;
  /** Changes each time results land. */
  version: ReadonlySignal<number>;
  /**
   * sync gives the files the next batches draw from and, when the model
   * changed, the keys still asked for: every other cached or queued key is
   * dropped, and a result that lands for one later is too. null keeps all.
   * theme is the wireframe theme the next batches draw in (null: Neutral).
   * Every key whose call failed, and that is still asked for, is asked for again.
   */
  sync(files: Files, keys: ReadonlySet<string> | null, theme?: Theme | null): void;
}

interface Options {
  /** Runs fn on the next frame: requestAnimationFrame, or a test's own. */
  schedule?: (fn: () => void) => void;
  /** Runs fn after ms: setTimeout, or a test's own. */
  delay?: (fn: () => void, ms: number) => void;
}

const defaultSchedule = (fn: () => void) => void requestAnimationFrame(() => fn());
const defaultDelay = (fn: () => void, ms: number) => void setTimeout(fn, ms);

export function createThumbs(core: Pick<StarboardCore, "renderMany">, { schedule = defaultSchedule, delay = defaultDelay }: Options = {},
): Thumbs {
  const cache = new Map<string, Thumb>();
  /** The keys whose call failed as a whole: their error, and the request to make again. */
  const failed = new Map<string, { thumb: Thumb; req: RenderReq }>();
  /** How many of its own retries each failed key has had since it was last wanted. */
  const retries = new Map<string, number>();
  const queue = new Map<string, RenderReq>();
  const drawing = new Set<string>();
  const version = signal(0);
  let files: Files = {};
  let theme: Theme | null = null;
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
      retries.delete(key);
      if (thumb && (live === null || live.has(key))) cache.set(key, thumb);
    });
    version.value++;
  };

  const fail = (batch: [string, RenderReq][], error: string) => {
    for (const [key, req] of batch) {
      drawing.delete(key);
      if (live !== null && !live.has(key)) continue;
      const n = retries.get(key) ?? 0;
      const wait = RETRY_DELAYS[n];
      const entry = { thumb: { error, call: { retrying: wait !== undefined } }, req };
      failed.set(key, entry);
      if (wait === undefined) continue;
      retries.set(key, n + 1);
      delay(() => {
        // Only if this failure still stands: a want or a sync since has asked again.
        if (failed.get(key) !== entry) return;
        failed.delete(key);
        queue.set(key, req);
        later();
      }, wait);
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
        theme ?? undefined,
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
      retries.delete(key);
      queue.set(key, { screen, formFactor });
      later();
    },
    get: (key) => cache.get(key) ?? failed.get(key)?.thumb,
    settled: (key) => cache.has(key),
    version,
    sync(next, keys, nextTheme = null) {
      files = next;
      theme = nextTheme;
      if (keys !== null) {
        live = keys;
        for (const key of [...cache.keys()]) if (!keys.has(key)) cache.delete(key);
        for (const key of [...queue.keys()]) if (!keys.has(key)) queue.delete(key);
      }
      const retry = [...failed];
      failed.clear();
      retries.clear();
      for (const [key, { req }] of retry) if (live === null || live.has(key)) queue.set(key, req);
      later();
    },
  };
}

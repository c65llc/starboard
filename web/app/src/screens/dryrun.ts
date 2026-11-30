// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Asking core, without saving, whether an edit is allowed: the canvas does it
// for every place a drag or a keyboard move points at. Core is asked one
// place at a time, and of the places waiting only the latest is kept (a
// place passed over is forgotten, and asked again if it is wanted). Answers
// are kept by key until the files change. A question dropped, or cleared with
// the files, is settled as "superseded", so nothing awaiting it hangs.

import { refusalText } from "./canvas.ts";

/** What core said about one place. */
export type Verdict =
  | { state: "pending" }
  | { state: "ok" }
  | { state: "refused"; message: string }
  /** Asked no more: the place was passed over, or the files changed. It says nothing about the edit. */
  | { state: "superseded" };

interface Waiting {
  gen: Generation;
  key: string;
  settle(v: Verdict): void;
  op: () => Promise<unknown>;
}

interface Generation {
  done: Map<string, Verdict>;
  asked: Map<string, Promise<Verdict>>;
}

const fresh = (): Generation => ({ done: new Map(), asked: new Map() });

export interface DryRuns<Op> {
  /** check asks about op under key (once a generation) and resolves with the answer. */
  check(key: string, op: Op): Promise<Verdict>;
  /** verdict is what is known of key now: pending while asked, undefined if never. */
  verdict(key: string): Verdict | undefined;
  /** reset forgets every answer, and settles the question waiting as superseded. */
  reset(): void;
}

/**
 * dryRuns asks run for each op; changed is called whenever a verdict is
 * recorded or dropped, so a view can redraw.
 */
export function dryRuns<Op>(run: (op: Op) => Promise<unknown>, changed: () => void): DryRuns<Op> {
  let gen = fresh();
  let busy = false;
  let next: Waiting | null = null;

  const pump = () => {
    const want = next;
    if (busy || !want) return;
    next = null;
    busy = true;
    want
      .op()
      .then(
        (): Verdict => ({ state: "ok" }),
        (err: unknown): Verdict => ({ state: "refused", message: refusalText(err instanceof Error ? err.message : String(err)) }),
      )
      .then((v) => {
        busy = false;
        // An answer that arrives after a reset is of files that are gone: whoever awaits it is told
        // it was superseded, not that the place is allowed.
        if (gen === want.gen) {
          want.gen.done.set(want.key, v);
          changed();
          want.settle(v);
        } else want.settle({ state: "superseded" });
        pump();
      });
  };

  return {
    check(key, op) {
      const had = gen.asked.get(key);
      if (had) return had;
      const skipped = next;
      if (skipped) {
        // The place passed over is forgotten (and asked again if wanted); whoever awaits it is told.
        skipped.gen.asked.delete(skipped.key);
        skipped.gen.done.delete(skipped.key);
        skipped.settle({ state: "superseded" });
        next = null;
      }
      const g = gen;
      g.done.set(key, { state: "pending" });
      changed();
      const asked = new Promise<Verdict>((settle) => {
        next = { gen: g, key, settle, op: () => run(op) };
      });
      g.asked.set(key, asked);
      pump();
      return asked;
    },
    verdict: (key) => gen.done.get(key),
    reset() {
      const waiting = next;
      next = null;
      gen = fresh();
      waiting?.settle({ state: "superseded" });
      changed();
    },
  };
}

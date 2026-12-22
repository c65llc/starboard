// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What is chosen or typed in the inspector and cannot be saved yet, such as
// an interaction whose screen is still to be picked. It is kept while the
// reader looks at another region or view, for the open project only.

import { computed, signal } from "@preact/signals";

import type { Host } from "./host/host.ts";
import { app, registerPendingDraft } from "./store.ts";

interface Held {
  owner: Host | null;
  entries: ReadonlyMap<string, unknown>;
}

const NONE: ReadonlyMap<string, unknown> = new Map();
const held = signal<Held>({ owner: null, entries: NONE });
let isRegistered = false;

/** entries is the open project's drafts by key. */
function entries(): ReadonlyMap<string, unknown> {
  const { owner, entries: kept } = held.value;
  return owner === app.host.value ? kept : NONE;
}

/** draftOf is the draft kept under key, or undefined. The caller that wrote it knows its type. */
export function draftOf<T>(key: string): T | undefined {
  return entries().get(key) as T | undefined;
}

/** keepDraft keeps value under key for the open project; undefined forgets it. */
export function keepDraft(key: string, value: unknown): void {
  const next = new Map(entries());
  if (value === undefined) {
    if (!next.delete(key)) return;
  } else {
    next.set(key, value);
    if (!isRegistered) {
      isRegistered = true;
      registerPendingDraft(computed(() => entries().size > 0));
    }
  }
  held.value = { owner: app.host.value, entries: next };
}

/** countDrafts is how many things typed in the open project are not saved. */
export function countDrafts(): number {
  return entries().size;
}

/** forgetDrafts drops every draft. */
export function forgetDrafts(): void {
  held.value = { owner: null, entries: NONE };
}

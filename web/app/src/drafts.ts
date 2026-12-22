// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// What is chosen or typed in the inspector and cannot be saved yet, such as
// an interaction whose screen is still to be picked. It is kept while the
// reader looks at another region or view, for the open project only.

import { computed, signal } from "@preact/signals";

import type { Model } from "@c65llc/starboard-core";

import type { Host } from "./host/host.ts";
import { app, registerPendingDraft } from "./store.ts";

interface Kept {
  value: unknown;
  /** Whether what it was typed for is still in the project as it was; a draft of anything else can never be finished. */
  isCurrent: (model: Model) => boolean;
}

interface Held {
  owner: Host | null;
  entries: ReadonlyMap<string, Kept>;
}

const NONE: ReadonlyMap<string, Kept> = new Map();
const held = signal<Held>({ owner: null, entries: NONE });
let isRegistered = false;

/** entries is the open project's drafts by key. */
function entries(): ReadonlyMap<string, Kept> {
  const { owner, entries: kept } = held.value;
  return owner === app.host.value ? kept : NONE;
}

/** current is entries without those whose owner is gone; while the project does not load, they all wait. */
function current(): Kept[] {
  const model = app.model.value;
  return [...entries().values()].filter((kept) => model === null || kept.isCurrent(model));
}

/** draftOf is the draft kept under key, or undefined. The caller that wrote it knows its type. */
export function draftOf<T>(key: string): T | undefined {
  return entries().get(key)?.value as T | undefined;
}

/** keepDraft keeps value under key for the open project, for as long as isCurrent holds of it; undefined forgets it. */
export function keepDraft(key: string, value: unknown, isCurrent: Kept["isCurrent"] = () => true): void {
  const next = new Map(entries());
  if (value === undefined) {
    if (!next.delete(key)) return;
  } else {
    next.set(key, { value, isCurrent });
    if (!isRegistered) {
      isRegistered = true;
      registerPendingDraft(computed(() => current().length > 0));
    }
  }
  held.value = { owner: app.host.value, entries: next };
}

/** countDrafts is how many things typed in the open project are not saved. */
export function countDrafts(): number {
  return current().length;
}

/** forgetDrafts drops every draft. */
export function forgetDrafts(): void {
  held.value = { owner: null, entries: NONE };
}

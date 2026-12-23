// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A region's interactions: one group each, "when" and "then" chosen from
// menus of what the project has. A group that still needs something, such as
// the screen it leads to, says so, is kept while the reader looks elsewhere,
// and saves with the others once it has it.

import type { InteractionAction, Model, Region } from "@c65llc/starboard-core";

import { draftOf, keepDraft } from "../drafts.ts";
import { interactionsWritten, missingFrom, splitTrigger, tokenName, tokenReference, transitionProblem, withAction } from "../screens/properties.ts";
import type { InteractionRow } from "../screens/properties.ts";
import { closeIds } from "../screens/naming.ts";
import { actionWords, triggerWords } from "../screens/words.ts";
import { without } from "../without.ts";
import { Select, TextField } from "./Fields.tsx";
import { useOptimistic } from "./optimistic.ts";

/** What an interaction can refer to: the project's screens and their states, and this layout's regions. */
export interface InteractionOffers {
  triggers: readonly string[];
  actions: readonly InteractionAction[];
  screens: readonly { id: string; states: readonly string[] }[];
  /** The states of the screen being edited; none in a widget, which belongs to no screen. */
  states: readonly string[];
  regions: readonly string[];
  /** The design system's transition tokens, by name; none while they are not known. */
  transitions: readonly string[];
  /** The id of the datalist of transition tokens. */
  transitionList: string;
}

interface Draft {
  /** The saved interactions the draft started from: once they change, it no longer applies. */
  base: string;
  rows: InteractionRow[];
}

interface Props {
  region: Region;
  /** Names the region among the project's, for its draft. */
  draftKey: string;
  /** Whether model still has this region, with base as the interactions its file holds. */
  isCurrent: (model: Model, base: string) => boolean;
  offers: InteractionOffers;
  commit(rows: InteractionRow[]): unknown;
}

/**
 * goneFrom says what row names that the project no longer has, or undefined
 * when nothing: a kept draft can outlive the screen, state or region chosen
 * in it. What a saved row already names is the file's to report, and must
 * not hold back another change.
 */
function goneFrom(row: InteractionRow, offers: InteractionOffers, saved: readonly InteractionRow[]): string | undefined {
  const target = offers.screens.find((s) => s.id === row.to);
  if (row.to && !target && !saved.some((old) => old.to === row.to)) return `The screen ${row.to} is no longer there. Choose another.`;
  if (row.state && !(row.to ? target?.states ?? [] : offers.states).includes(row.state) && !saved.some((old) => old.to === row.to && old.state === row.state)) return `The state ${row.state} is no longer there. Choose another.`;
  if (row.target && !offers.regions.includes(row.target) && !saved.some((old) => old.target === row.target)) return `The region ${row.target} is no longer there. Choose another.`;
  return undefined;
}

function Row({ row, at, missing, offers, change, remove }: { row: InteractionRow; at: number; missing: string | undefined; offers: InteractionOffers; change(row: InteractionRow): void; remove(): void }) {
  const [kind, argument] = splitTrigger(row.trigger);
  const needs = offers.actions.find((a) => a.action === row.action)?.needs;
  const target = offers.screens.find((s) => s.id === row.to);
  return (
    <fieldset class="inspector__interaction">
      <legend>Interaction {at + 1}</legend>
      <Select
        label="When"
        value={kind}
        options={[...offers.triggers.map((t) => ({ value: t, label: triggerWords(t) })), { value: "key", label: "A key is pressed" }, { value: "after", label: "Time passes" }]}
        commit={(v) => change({ ...row, trigger: v === "key" || v === "after" ? `${v}:` : v })}
      />
      {kind === "key" ? <TextField label="Key" value={argument} placeholder="escape or cmd+k" commit={(v) => change({ ...row, trigger: `key:${v.toLowerCase()}` })} /> : null}
      {kind === "after" ? <TextField label="Delay" value={argument} placeholder="500ms, 4s or a duration token" commit={(v) => change({ ...row, trigger: `after:${v}` })} /> : null}
      <Select label="Then" value={row.action} options={offers.actions.map((a) => ({ value: a.action, label: actionWords(a.action) }))} commit={(v) => change(withAction(row, v, offers.actions))} />
      {needs === "to" ? (
        <Select
          label="Screen"
          value={row.to ?? ""}
          options={offers.screens.map((s) => s.id)}
          commit={(v) => change({ ...without(row, "state"), to: v })}
        />
      ) : null}
      {needs === "to" && (target?.states.length || row.state) ? (
        <Select
          label="Opens in"
          value={row.state ?? ""}
          options={[{ value: "", label: "Its first state" }, ...(target?.states ?? [])]}
          commit={(v) => change(v ? { ...row, state: v } : without(row, "state"))}
        />
      ) : null}
      {needs === "state" ? (
        <Select label="State" value={row.state ?? ""} options={offers.states} hint={offers.states.length === 0 ? "Add states to the screen first." : undefined} commit={(v) => change({ ...row, state: v })} />
      ) : null}
      {needs === "target" ? <Select label="Region" value={row.target ?? ""} options={offers.regions} commit={(v) => change({ ...row, target: v })} /> : null}
      <TextField
        label="Transition"
        value={tokenName(row.transition)}
        list={offers.transitionList}
        placeholder="None"
        check={(v) => transitionProblem(v, offers.transitions)}
        remedies={(v) => closeIds(v, offers.transitions).map((name) => ({ label: `Use ${name}`, run: () => change({ ...row, transition: tokenReference(name) ?? "" }) }))}
        commit={(v) => {
          const transition = tokenReference(v);
          change(transition ? { ...row, transition } : without(row, "transition"));
        }}
      />
      {missing ? <p class="field__problem" role="status">Not saved yet. {missing}</p> : null}
      <button type="button" class="button button--small" onClick={remove}>
        Remove interaction {at + 1}
      </button>
    </fieldset>
  );
}

export function Interactions({ region, draftKey, isCurrent, offers, commit }: Props) {
  const [saved, edit] = useOptimistic(interactionsWritten(region));
  const base = JSON.stringify(saved);
  const key = `interactions:${draftKey}`;
  const draft = draftOf<Draft>(key);
  const rows = draft?.base === base ? draft.rows : saved;
  const problemOf = (row: InteractionRow) => missingFrom(row, offers.actions) ?? goneFrom(row, offers, saved);
  const change = (next: InteractionRow[]) => {
    if (next.some(problemOf)) {
      keepDraft(key, { base, rows: next } satisfies Draft, (model) => isCurrent(model, base));
      return;
    }
    keepDraft(key, undefined);
    if (JSON.stringify(next) !== base) edit(() => next, () => commit(next));
  };
  return (
    <div class="inspector__interactions">
      {rows.map((row, at) => (
        <Row key={at} row={row} at={at} missing={problemOf(row)} offers={offers} change={(next) => change(rows.map((old, i) => (i === at ? next : old)))} remove={() => change(rows.filter((_old, i) => i !== at))} />
      ))}
      {rows.length === 0 ? <p class="inspector__hint">Nothing happens here besides the region's own link.</p> : null}
      <button type="button" class="button button--small" onClick={() => change([...rows, { trigger: "tap", action: "navigate" }])}>
        Add interaction
      </button>
    </div>
  );
}

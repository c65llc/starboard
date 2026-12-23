// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A region's less-used properties, each with a control that knows its shape:
// what it does, when it shows, how it is drawn, and a navigation region's
// entries. "Edit as code" holds the structured ones as the file has them.

import type { Model, NavItem, Region, Screen, Widget } from "@c65llc/starboard-core";

import { layoutValue, navItemsSource, regionPropertySource } from "../screens/logic.ts";
import { interactionsWritten, namedRegions, regionIdentity, regionsIn, tokenName, tokenReference, transitionProblem, widthWritten } from "../screens/properties.ts";
import { closeIds } from "../screens/naming.ts";
import { Checks, Fold, Select, TextField } from "./Fields.tsx";
import { Interactions } from "./Interactions.tsx";
import { useOptimistic } from "./optimistic.ts";
import { PropertyField } from "./PropertyField.tsx";
import type { PropertyKind } from "./PropertyField.tsx";

const TRANSITIONS = "inspector-transitions";
const NAVIGATION = ["tabs", "nav", "menu"];

interface Props {
  region: Region;
  /** The screen the region is on, or the widget it is in. */
  screen?: Screen | undefined;
  widget?: Widget | undefined;
  model?: Model | undefined;
  screenIds: readonly string[];
  /** The design system's transition tokens, by name. */
  transitions?: readonly string[] | undefined;
  /** Whether the region's kind holds children. */
  isContainer: boolean;
  /** set sets key on the region, or on its navigation entry at path. */
  set(key: string, value: unknown, path?: string): unknown;
  setSource?: ((key: string, source: string) => unknown) | undefined;
  preview?: ((key: string, source: string) => Promise<void>) | undefined;
}

/** Entries are a navigation region's links, in order. */
function Entries({ region, screenIds, set, setSource }: Pick<Props, "region" | "screenIds" | "set" | "setSource">) {
  const [items, edit] = useOptimistic(region.items);
  // Core keeps an entry's typed parameters only when the list is written as source.
  const rewrite = (change: <T>(entries: T[], added: T) => T[]) => {
    if (!setSource) return;
    const label = `Entry ${items.length + 1}`;
    const added: NavItem = { label, to: "", requires: "", status: "", path: "", line: 0 };
    edit(
      (now) => change(now, added).map((item, at) => ({ ...item, path: `${region.path}.items[${at}]` })),
      () => setSource("items", navItemsSource({ ...region, items }, (entries) => change(entries, { label }))),
    );
  };
  const setOn = (at: number, path: string, key: "label" | "to", value: string) =>
    edit((now) => now.map((item, i) => (i === at ? { ...item, [key]: value } : item)), () => set(key, value || null, path));
  return (
    <>
      {items.map((item, at) => (
        <fieldset key={at} class="inspector__interaction">
          <legend>Entry {at + 1}</legend>
          <TextField label="Entry label" value={item.label} required commit={(v) => setOn(at, item.path, "label", v)} />
          <Select label="Goes to" value={item.to} options={[{ value: "", label: "Nowhere yet" }, ...screenIds]} commit={(v) => setOn(at, item.path, "to", v)} />
          {setSource ? (
            <div class="inspector__buttons">
              <button type="button" class="button button--small" aria-label={`Move ${item.label} up`} disabled={at === 0} onClick={() => rewrite((entries) => [...entries.slice(0, at - 1), ...entries.slice(at, at + 1), ...entries.slice(at - 1, at), ...entries.slice(at + 1)])}>
                ↑
              </button>
              <button type="button" class="button button--small" aria-label={`Remove ${item.label}`} onClick={() => rewrite((entries) => entries.filter((_entry, i) => i !== at))}>
                Remove
              </button>
            </div>
          ) : null}
        </fieldset>
      ))}
      {setSource ? (
        <button type="button" class="button button--small" onClick={() => rewrite((entries, added) => [...entries, added])}>
          Add entry
        </button>
      ) : null}
    </>
  );
}

/** Styles is the token each part of the region is painted with. */
function Styles({ region, roles, set }: { region: Region; roles: readonly string[]; set(key: string, value: unknown): unknown }) {
  const [style, edit] = useOptimistic(region.style);
  const offered = [...new Set([...roles, ...Object.keys(style)])];
  return (
    <>
      {offered.map((role) => (
        <TextField
          key={role}
          label={`${role.charAt(0).toUpperCase()}${role.slice(1)} token`}
          value={style[role] ?? ""}
          placeholder="From the kind"
          commit={(v) => {
            const next = { ...style, [role]: v };
            const kept = Object.fromEntries(Object.entries(next).filter(([, token]) => token !== ""));
            edit(() => kept, () => set("style", Object.keys(kept).length > 0 ? kept : null));
          }}
        />
      ))}
    </>
  );
}

/** Overrides is what an instance says instead of its widget's labels. */
function Overrides({ region, set }: { region: Region; set(key: string, value: unknown): void }) {
  // An instance's parts are named "instance/part"; set takes the part's own name.
  const parts: { name: string; label: string }[] = [];
  const walk = (part: Region) => {
    const name = part.name.slice(part.name.lastIndexOf("/") + 1);
    if (name && part.inWidget === region.widget && !part.widget && (part.label || region.set[name]?.label !== undefined)) parts.push({ name, label: part.label });
    part.children.forEach(walk);
    if (part.item) walk(part.item);
  };
  region.children.forEach(walk);
  if (region.item) walk(region.item);
  if (parts.length === 0) return <p class="inspector__hint">This widget has no labels to change.</p>;
  return (
    <>
      {parts.map(({ name, label }) => {
        const own = region.set[name]?.label;
        return <TextField key={name} label={name} value={own ?? ""} placeholder={own === undefined ? label : "The widget's"} hint={own === undefined ? undefined : "Clear it to use the widget's label."} commit={(v) => set(`set.${name}.label`, v || null)} />;
      })}
    </>
  );
}

export function RegionProperties({ region, screen, widget, model, screenIds, transitions, isContainer, set, setSource, preview }: Props) {
  const owned = region.widget ? region.instanceProperties ?? region : region;
  const layout = screen ? Object.values(screen.layouts).find((override) => holds(override, region)) ?? screen.layout : widget?.layout ?? [];
  const identity = regionIdentity(layout, region);
  const states = screen?.states ?? [];
  const [shownIn, editIn] = useOptimistic(owned.in);
  const values = layoutValue([region])[0] as Record<string, unknown>;
  const code: [key: string, label: string, kind: PropertyKind][] = [
    region.widget ? ["set", "Changes to the widget", "object"] : ["style", "Style", "object"],
    ["on", "Interactions", "array"],
  ];
  if (isContainer && !region.widget) code.push(["children", "Child regions", "array"]);
  if (region.kind === "list" && !region.widget) code.push(["item", "List row", "object"], ["empty", "Empty state", "object"]);
  if (NAVIGATION.includes(region.kind) && !region.widget) code.push(["items", "Entries", "array"]);
  return (
    <>
      <datalist id={TRANSITIONS}>{transitions?.map((name) => <option key={name} value={name} />)}</datalist>
      {NAVIGATION.includes(region.kind) && !region.widget ? (
        <Fold label="Entries">
          <Entries region={region} screenIds={screenIds} set={set} setSource={setSource} />
        </Fold>
      ) : null}
      {region.widget ? (
        <Fold label="Labels in this instance">
          <Overrides region={region} set={set} />
        </Fold>
      ) : null}
      <Fold label="Interactions">
        <Interactions
          region={region}
          draftKey={`${screen ? `screen:${screen.id}` : `widget:${widget?.id ?? ""}`}:${identity}`}
          isCurrent={(now, base) => {
            const owner = screen ? now.screens.find((s) => s.id === screen.id) : now.widgets.find((w) => w.id === widget?.id);
            if (!owner) return false;
            const layouts = [owner.layout, ...("layouts" in owner ? Object.values(owner.layouts) : [])];
            return layouts.some((each) => regionsIn(each).some((r) => regionIdentity(each, r) === identity && JSON.stringify(interactionsWritten(r)) === base));
          }}
          offers={{
            triggers: model?.triggers ?? [...new Set(interactionsWritten(region).map((row) => row.trigger))],
            // A widget belongs to no screen, so nothing in it can name a state.
            actions: model?.actions?.filter((action) => screen !== undefined || action.needs !== "state") ?? [...new Set(interactionsWritten(region).map((row) => row.action))].map((action) => ({ action, needs: "" })),
            screens: screen && model ? model.screens : screenIds.map((id) => ({ id, states: [] })),
            states,
            regions: namedRegions(layout),
            transitions: transitions ?? [],
            transitionList: TRANSITIONS,
          }}
          commit={(rows) => set("on", rows.length > 0 ? rows : null)}
        />
        {!region.widget && region.to ? (
          <TextField label="Transition" hint={`How ${region.to} arrives from Navigates to.`} value={tokenName(region.transition)} list={TRANSITIONS} placeholder="From its presentation" check={(v) => transitionProblem(v, transitions ?? [])}
            remedies={(v) => closeIds(v, transitions ?? []).map((name) => ({ label: `Use ${name}`, run: () => void set("transition", tokenReference(name)) }))} commit={(v) => set("transition", tokenReference(v))} />
        ) : null}
      </Fold>
      {screen ? (
        <Fold label="Shown in states">
          {states.length > 0 ? <Checks legend="Shows in" options={states} value={shownIn} commit={(v) => editIn(() => v ?? undefined, () => set("in", v))} /> : <p class="inspector__hint">This screen has one state. Add more under the screen's States to show this region in only some of them.</p>}
        </Fold>
      ) : null}
      <Fold label="Size and style">
        <TextField
          label="Width"
          value={owned.width ?? ""}
          hint="Pixels, or a fraction of the row such as 1/3."
          check={(v) => (widthWritten(v) === undefined ? "Enter whole pixels, such as 240, or a fraction, such as 1/3." : undefined)}
          commit={(v) => set("width", widthWritten(v))}
        />
        {region.kind === "list" && !region.widget ? <TextField label="Label when empty" value={region.empty?.label ?? ""} placeholder="Nothing here yet" commit={(v) => set("empty", v ? { label: v } : null)} /> : null}
        {!region.widget ? <Styles region={region} roles={model?.styleRoles ?? []} set={set} /> : null}
        <TextField label="Region platform note" multiline value={owned.platformNote ?? ""} commit={(v) => set("platformNote", v || null)} />
      </Fold>
      <Fold label="Edit region as code">
        <p class="field__hint">The same properties as YAML, for what the controls above do not cover.</p>
        {code.map(([key, label, kind]) => {
          const source = setSource ? regionPropertySource(region, key) : undefined;
          return (
            <PropertyField
              key={`${region.path}:${key}:${source ?? JSON.stringify(values[key])}`}
              label={`${label} as code`}
              kind={kind}
              value={values[key]}
              source={source}
              check={preview ? (text) => preview(key, text) : undefined}
              commitSource={setSource ? (text) => setSource(key, text) : undefined}
              commit={(value) => set(key, value)}
            />
          );
        })}
      </Fold>
    </>
  );
}

/** holds reports whether region is somewhere in layout. */
function holds(layout: readonly Region[], region: Region): boolean {
  return layout.some((r) => r.path === region.path || holds(r.children, region) || (r.item !== null && holds([r.item], region)));
}

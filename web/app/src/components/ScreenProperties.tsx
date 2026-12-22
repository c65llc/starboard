// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A screen's less-used properties, each with a control that knows its shape:
// where it appears, its states, the files that build it and the design it
// follows. "Edit as code" holds the same properties as the file has them.

import type { Model, Screen } from "@c65llc/starboard-core";

import { compOn, compWith, listOf, mapOf, stateProblem, textOf, withKey } from "../screens/properties.ts";
import { without } from "../without.ts";
import { Checks, Fold, ListField, Select, TextField } from "./Fields.tsx";
import { useOptimistic } from "./optimistic.ts";
import { PropertyField } from "./PropertyField.tsx";
import type { PropertyKind } from "./PropertyField.tsx";

const CODE: readonly [key: string, label: string, kind: PropertyKind][] = [
  ["status", "Status", "status"],
  ["states", "States", "strings"],
  ["files", "Files", "files"],
  ["screenshots", "Screenshots", "stringMap"],
  ["comp", "Design comp", "comp"],
];

const PER_PLATFORM = "per-platform";

/** StatusFields is one status for every platform, or one for each. */
function StatusFields({ screen, set }: { screen: Screen; set(value: unknown): void }) {
  // It may name a platform the screen is not on now: that one's status stays for when it is.
  const written = mapOf(screen, "status");
  const isSplit = Object.keys(written).length > 0;
  const statuses = ["shipped", "proposed"];
  const all = textOf(screen, "status");
  const each = Object.fromEntries(screen.platforms.map((platform) => [platform, String(written[platform] ?? (all || (screen.status[platform] ?? "shipped")))]));
  return (
    <>
      <Select
        label="Status"
        value={isSplit ? PER_PLATFORM : textOf(screen, "status") || "shipped"}
        options={[
          { value: "shipped", label: "Shipped" },
          { value: "proposed", label: "Proposed: still to be built" },
          ...(isSplit || screen.platforms.length > 1 ? [{ value: PER_PLATFORM, label: "Different on each platform" }] : []),
        ]}
        commit={(v) => set(v === PER_PLATFORM ? each : v)}
      />
      {isSplit ? screen.platforms.map((platform) => <Select key={platform} label={`Status on ${platform}`} value={each[platform] ?? "shipped"} options={statuses} commit={(v) => set({ ...written, ...each, [platform]: v })} />) : null}
    </>
  );
}

function DesignFields({ screen, set }: { screen: Screen; set(key: string, value: unknown): void }) {
  const hasComp = screen.properties?.["comp"] !== undefined && screen.properties["comp"] !== "pending";
  const note = textOf(screen, "fidelityNote");
  const fidelity = textOf(screen, "fidelity");
  return (
    <>
      {screen.formFactors.map((name) => {
        const path = compOn(screen, name);
        return path === null ? (
          <p key={name} class="inspector__hint">The {name} design comes from a design tool. Change it under Edit as code.</p>
        ) : (
          <TextField
            key={name}
            label={screen.formFactors.length > 1 ? `Design for ${name}` : "Design"}
            value={path}
            placeholder={`designs/${screen.id}.${name}.png`}
            commit={(v) => {
              const next = compWith(screen, name, v);
              // Fidelity compares with a design, so it goes with the last one.
              if (next === null && fidelity) set("fidelity", null);
              set("comp", next);
            }}
          />
        );
      })}
      {screen.properties?.["comp"] === "pending" ? <p class="inspector__hint">The design is marked as still to come.</p> : null}
      {hasComp ? (
        <>
          <Select
            label="Fidelity"
            value={fidelity}
            hint={note ? undefined : "To waive it, say why in the note first."}
            options={[
              { value: "", label: "Not compared" },
              { value: "matched", label: "Matched: the build follows the design" },
              { value: "drifted", label: "Drifted: the build has moved away" },
              ...(note || fidelity === "waived" ? [{ value: "waived", label: "Waived: it may differ" }] : []),
            ]}
            commit={(v) => set("fidelity", v || null)}
          />
          <TextField
            label="Fidelity note"
            multiline
            value={note}
            check={(v) => (v === "" && fidelity === "waived" ? "A waived design needs its reason. Choose another fidelity to remove the note." : undefined)}
            commit={(v) => set("fidelityNote", v || null)}
          />
        </>
      ) : null}
    </>
  );
}

interface Props {
  screen: Screen;
  model?: Model | undefined;
  set(key: string, value: unknown): unknown;
}

export function ScreenProperties({ screen: saved, model, set: write }: Props) {
  const [properties, edit] = useOptimistic(saved.properties ?? {});
  const screen: Screen = { ...saved, properties };
  const set = (key: string, value: unknown) => edit((now) => (value === null ? without(now, key) : { ...now, [key]: value }), () => write(key, value));
  const files = mapOf(screen, "files");
  const screenshots = mapOf(screen, "screenshots");
  const area = textOf(screen, "area") || screen.area;
  const pathsOf = (platform: string): string[] => {
    const paths = files[platform];
    return Array.isArray(paths) ? paths.filter((path): path is string => typeof path === "string") : [];
  };
  return (
    <>
      <Fold label="Where it appears">
        {model && model.areas.length > 0 ? <Select label="Area" value={area} options={model.areas} commit={(v) => set("area", v)} /> : <TextField label="Area" value={area} required commit={(v) => set("area", v)} />}
        <StatusFields screen={screen} set={(value) => set("status", value)} />
        <Checks legend="Platforms" options={model?.platforms ?? screen.platforms} value={listOf(screen, "platforms")} commit={(v) => set("platforms", v)} />
        <Checks legend="Form factors" options={model?.formFactors ?? screen.formFactors} value={listOf(screen, "formFactors")} commit={(v) => set("formFactors", v)} />
        <TextField label="Platform note" multiline value={textOf(screen, "platformNote")} commit={(v) => set("platformNote", v || null)} />
      </Fold>
      <Fold label="States">
        <ListField
          legend="States"
          noun="state"
          values={listOf(screen, "states") ?? []}
          placeholder="empty"
          hint="The first is the one the screen opens in. A region can show in only some of them."
          isOrdered
          check={stateProblem}
          commit={(v) => set("states", v.length > 0 ? v : null)}
        />
      </Fold>
      <Fold label="Files and screenshots">
        {screen.platforms.map((platform) => (
          <div key={platform}>
            <ListField
              legend={`Files on ${platform}`}
              noun="file"
              values={pathsOf(platform)}
              placeholder="src/screens/timeline.tsx"
              commit={(v) => set("files", withKey(files, platform, v))}
            />
            <TextField label={`Screenshot on ${platform}`} value={typeof screenshots[platform] === "string" ? screenshots[platform] : ""} placeholder="docs/screenshots/timeline.png" commit={(v) => set("screenshots", withKey(screenshots, platform, v))} />
          </div>
        ))}
      </Fold>
      <Fold label="Design">
        <DesignFields screen={screen} set={set} />
      </Fold>
      <Fold label="Edit screen as code">
        <p class="field__hint">The same properties as JSON, for what the controls above do not cover.</p>
        {CODE.map(([key, label, kind]) => (
          <PropertyField key={`${key}:${JSON.stringify(screen.properties?.[key])}`} label={`${label} as code`} kind={kind} value={screen.properties?.[key]} commit={(value) => set(key, value)} />
        ))}
      </Fold>
    </>
  );
}

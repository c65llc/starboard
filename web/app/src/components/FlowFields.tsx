// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow's front matter as fields: one for every key core's flow parser
// accepts (model.flowKeys). They save as they are typed (flows/session.ts).

import type { Flow, Model } from "@c65llc/starboard-core";

import { metaValue } from "../flows/body.ts";
import type { FlowSession } from "../flows/session.ts";

interface Props {
  session: FlowSession;
  flow: Flow;
  model: Model;
}

const LABELS: Record<string, string> = {
  id: "ID",
  title: "Title",
  status: "Status",
  entry: "Entry screen",
  actors: "Actors",
  platforms: "Platforms",
};

const HINTS: Record<string, string> = {
  actors: "Separate with commas",
  platforms: "Separate with commas; none means every platform",
};

export function FlowFields({ session, flow, model }: Props) {
  const drafts = session.drafts.value;
  const invalid = session.plan().invalid;
  const value = (key: string) => drafts[key] ?? metaValue(flow, key);
  const ids = model.screens.map((s) => s.id);
  const field = (key: string) => {
    const label = LABELS[key] ?? key;
    const id = `flow-field-${key}`;
    const bad = invalid.includes(key);
    const hint = bad ? `${label} is required: fill it in to save the flow.` : key === "id" ? "The file's name, so it is not changed here." : HINTS[key];
    const describe = hint ? `${id}-hint` : undefined;
    const common = {
      id,
      "aria-invalid": bad ? ("true" as const) : undefined,
      "aria-describedby": describe,
    };
    const set = (v: string) => session.setMeta(key, v);
    let control;
    if (key === "id") {
      // Lint refuses an ID that is not the file's name, so the only change offered is back to it.
      control = (
        <>
          <input {...common} type="text" value={value(key)} readOnly />
          {value(key) !== flow.id ? (
            <button type="button" class="button button--small" onClick={() => set(flow.id)}>
              Use {flow.id}
            </button>
          ) : null}
        </>
      );
    } else if (key === "status") {
      const v = value(key);
      control = (
        <select {...common} value={v} onChange={(e) => set(e.currentTarget.value)}>
          {v === "" ? <option value="">(none)</option> : null}
          <option value="shipped">shipped</option>
          <option value="proposed">proposed</option>
        </select>
      );
    } else if (key === "entry") {
      const v = value(key);
      control = (
        <select {...common} value={v} onChange={(e) => set(e.currentTarget.value)}>
          {v === "" ? <option value="">(none)</option> : null}
          {v !== "" && !ids.includes(v) ? <option value={v}>{`${v} (not registered)`}</option> : null}
          {ids.map((sid) => (
            <option key={sid} value={sid}>
              {sid}
            </option>
          ))}
        </select>
      );
    } else {
      control = <input {...common} type="text" value={value(key)} onInput={(e) => set(e.currentTarget.value)} />;
    }
    return (
      <div key={key} class={`field flow-fields__field flow-fields__field--${key}${bad ? " field--invalid" : ""}`}>
        <label for={id}>{label}</label>
        {control}
        {hint ? (
          <span id={`${id}-hint`} class={bad ? "field__problem" : "field__hint"}>
            {hint}
          </span>
        ) : null}
      </div>
    );
  };
  return (
    <fieldset class="flow-fields">
      <legend class="visually-hidden">Front matter</legend>
      {model.flowKeys.map(field)}
    </fieldset>
  );
}

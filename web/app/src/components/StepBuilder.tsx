// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The first steps of a flow that has none: a row each, with the screen it
// happens on, the region used there and what the person does. Adding them
// writes the flow's numbered steps and its diagram (flows/step-builder.ts).

import type { Flow, Model } from "@c65llc/starboard-core";

import { draftOf, keepDraft } from "../drafts.ts";
import { splitFlow } from "../flows/body.ts";
import { builtBody, isUnwritten } from "../flows/step-builder.ts";
import type { BuiltStep } from "../flows/step-builder.ts";
import { namedRegions } from "../screens/properties.ts";
import { app } from "../store.ts";

export function StepBuilder({ flow, model, add }: { flow: Flow; model: Model; add(body: string, entry: string): void }) {
  const key = `flow-steps:${flow.id}`;
  const start: BuiltStep = { screen: model.screens.some((s) => s.id === flow.entry) ? flow.entry : model.screens[0]?.id ?? "", region: "", action: "" };
  const steps = draftOf<BuiltStep[]>(key) ?? [start];
  const change = (next: BuiltStep[]) => keepDraft(key, next, (now) => now.flows.some((f) => f.id === flow.id && f.steps.length === 0 && isUnwritten(splitFlow(app.files.value[f.file] ?? "").body)));
  const update = (at: number, fields: Partial<BuiltStep>) => change(steps.map((step, i) => (i === at ? { ...step, ...fields } : step)));
  /** The step after one whose region links somewhere most likely happens there. */
  const following = (): BuiltStep => {
    const last = steps[steps.length - 1] ?? start;
    const link = model.screens.find((s) => s.id === last.screen)?.edges.find((edge) => edge.region === last.region);
    return { screen: link?.to ?? last.screen, region: "", action: "" };
  };
  // Kept rows can outlive what they name: a screen or region removed since is shown as gone, and not written.
  const regionsOf = (id: string) => namedRegions(model.screens.find((s) => s.id === id)?.layout ?? []);
  const isScreenGone = (step: BuiltStep) => !model.screens.some((s) => s.id === step.screen);
  const isRegionGone = (step: BuiltStep) => step.region !== "" && !regionsOf(step.screen).includes(step.region);
  const broken = steps.flatMap((step, at) => (isScreenGone(step) ? [`Choose another screen for step ${at + 1}.`] : isRegionGone(step) ? [`Choose what step ${at + 1} uses.`] : []));
  if (model.screens.length === 0) return <p class="view__note">Add a screen first: a flow's steps happen on screens.</p>;
  return (
    <section class="step-builder" aria-labelledby="step-builder-title">
      <h2 id="step-builder-title">Add the first steps</h2>
      <p class="view__note">Say where each step happens. This writes the numbered steps and the diagram, and starts the flow on step 1’s screen; edit any of them afterwards.</p>
      <ol>
        {steps.map((step, at) => {
          return (
            <li key={at}>
              <fieldset>
                <legend class="visually-hidden">Step {at + 1}</legend>
                <label class="field">
                  <span>Screen</span>
                  <select value={step.screen} aria-invalid={isScreenGone(step)} onChange={(e) => update(at, { screen: e.currentTarget.value, region: "" })}>
                    {isScreenGone(step) ? <option value={step.screen}>{step.screen} (no longer there)</option> : null}
                    {model.screens.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title ? `${s.title} (${s.id})` : s.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label class="field">
                  <span>Uses</span>
                  <select value={step.region} aria-invalid={isRegionGone(step)} onChange={(e) => update(at, { region: e.currentTarget.value })}>
                    <option value="">The whole screen</option>
                    {isRegionGone(step) ? <option value={step.region}>{step.region} (no longer there)</option> : null}
                    {regionsOf(step.screen).map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label class="field">
                  <span>What the person does</span>
                  <input type="text" value={step.action} placeholder={step.region ? "Choose" : "Look at"} onInput={(e) => update(at, { action: e.currentTarget.value })} />
                </label>
                <button type="button" class="button button--small" aria-label={`Remove step ${at + 1}`} disabled={steps.length === 1} onClick={() => change(steps.filter((_step, i) => i !== at))}>
                  Remove
                </button>
              </fieldset>
            </li>
          );
        })}
      </ol>
      {broken.length > 0 ? <p class="alert" role="alert">{broken.join(" ")} The one chosen before was removed or renamed.</p> : null}
      <div class="step-builder__actions">
        <button type="button" class="button button--small" onClick={() => change([...steps, following()])}>
          Add another step
        </button>
        <button
          type="button"
          class="button button--primary button--small"
          disabled={broken.length > 0}
          onClick={() => {
            keepDraft(key, undefined);
            add(builtBody(steps), steps[0]?.screen ?? flow.entry);
          }}
        >
          Write {steps.length === 1 ? "this step" : `these ${steps.length} steps`}
        </button>
      </div>
    </section>
  );
}

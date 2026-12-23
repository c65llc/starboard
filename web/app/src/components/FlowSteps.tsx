// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The flow's steps, a row each: where the step happens (a screen, and what
// is used there), what the person does, and what happens otherwise. Where a
// step happens is the first reference in its sentence, so the two choices
// and the sentence always say the same thing (flows/steps.ts). A row moves
// by its handle: dragged, or with the arrow keys.

import type { TargetedPointerEvent } from "preact";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Flow, FlowPath, Screen } from "@c65llc/starboard-core";

import { moved, regionChoices } from "../flows/path.ts";
import type { RefSyntax } from "../flows/refs.ts";
import { isEmptyStep, nextStep, stepsFromPath, whereOf, withWhere } from "../flows/steps.ts";
import type { StepText, Where } from "../flows/steps.ts";
import { Icon } from "./icons.tsx";
import { RefInput } from "./RefInput.tsx";

interface Props {
  flow: Flow;
  steps: readonly StepText[];
  path: FlowPath;
  screens: ReadonlyMap<string, Screen>;
  syntax: RefSyntax;
  /** What lint says of each step, by its place in the list. */
  problems: ReadonlyMap<number, string>;
  /** The step whose screen the canvas has selected, to mark. */
  current: string | undefined;
  /** Takes the new steps: saved at once, or once the typing stops. */
  change(steps: StepText[], when: "now" | "idle"): void;
}

/** The parts of a row that take the focus after a change, as selectors: the last match does. */
const PARTS = { handle: ".flow-step__handle", text: ".flow-step__text textarea", otherwise: ".flow-step__branch textarea" };

/** WhereFields is a step's two choices: its screen, and the region used on it. */
function WhereFields({ at, where, screens, choose }: { at: number; where: Where | undefined; screens: ReadonlyMap<string, Screen>; choose(where: Where): void }) {
  const screen = where ? screens.get(where.screen) : undefined;
  const regions = where ? regionChoices(where, screens) : [];
  const isScreenGone = where !== undefined && !screen;
  const isRegionGone = where !== undefined && where.region !== "" && !regions.some((r) => r.value === where.region);
  return (
    <>
      <select
        class="flow-step__screen"
        aria-label={`Step ${at + 1}, screen`}
        value={where?.screen ?? ""}
        aria-invalid={isScreenGone ? true : undefined}
        onChange={(e) => choose({ screen: e.currentTarget.value, region: "", state: "" })}
      >
        {where ? null : <option value="">Choose a screen…</option>}
        {isScreenGone ? <option value={where.screen}>{where.screen} (not registered)</option> : null}
        {[...screens.values()].map((s) => (
          <option key={s.id} value={s.id}>
            {s.title || s.id}
          </option>
        ))}
      </select>
      <select
        class="flow-step__region"
        aria-label={`Step ${at + 1}, uses`}
        value={where?.region ?? ""}
        disabled={!where}
        aria-invalid={isRegionGone ? true : undefined}
        onChange={(e) => where && choose({ screen: where.screen, region: e.currentTarget.value, state: where.state })}
      >
        <option value="">The whole screen</option>
        {isRegionGone ? <option value={where.region}>{where.region} (not there)</option> : null}
        {regions.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </select>
    </>
  );
}

export function FlowSteps({ flow, steps, path, screens, syntax, problems, current, change }: Props) {
  const list = useRef<HTMLOListElement>(null);
  // The row being dragged, and where it would land.
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [said, setSaid] = useState("");
  // The step with a blank line for what happens otherwise: the file holds no blank one, so it is the row's until it has words.
  const [blank, setBlank] = useState<number | null>(null);
  /** What takes the focus once the list is drawn again: a part of a row, by its place. */
  const focusNext = useRef<{ at: number; part: keyof typeof PARTS } | null>(null);
  // Before the paint, so that what is typed next goes to it.
  useLayoutEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const row = list.current?.children[next.at];
    const found = row?.querySelectorAll<HTMLElement>(PARTS[next.part]);
    found?.[found.length - 1]?.focus();
  }, [steps, blank]);

  const update = (at: number, step: Partial<StepText>, when: "now" | "idle") => change(steps.map((s, i) => (i === at ? { ...s, ...step } : s)), when);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= steps.length || to === from) return;
    focusNext.current = { at: to, part: "handle" };
    setBlank(null);
    setSaid(`Step ${from + 1} is now step ${to + 1}.`);
    change(moved(steps, from, to), "now");
  };
  const add = () => {
    focusNext.current = { at: steps.length, part: "text" };
    change([...steps, nextStep(steps, path, flow.entry, screens, syntax)], "now");
  };

  const beginDrag = (e: TargetedPointerEvent<HTMLButtonElement>, from: number) => {
    if (e.button !== 0) return;
    const handle = e.currentTarget;
    const startY = e.clientY;
    let to = from;
    let isMoving = false;
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // The pointer has gone already: its own end event follows.
    }
    const onMove = (ev: PointerEvent) => {
      if (!isMoving && Math.abs(ev.clientY - startY) < 4) return;
      isMoving = true;
      const rows = [...(list.current?.children ?? [])];
      // The rows whose middle is above the pointer come before it; its own is not counted.
      to = rows.filter((row, i) => {
        const box = row.getBoundingClientRect();
        return i !== from && ev.clientY > box.top + box.height / 2;
      }).length;
      setDrag({ from, to });
    };
    const end = (isDropped: boolean) => () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey, true);
      setDrag(null);
      if (isDropped && isMoving) move(from, to);
    };
    const up = end(true);
    const cancel = end(false);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      cancel();
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey, true);
  };

  const canWrite = steps.length === 0 && path.places.some((p) => p.moves.length > 0);
  return (
    <section class="flow-steps" aria-labelledby="flow-steps-title">
      <div class="flow-section__head">
        <h2 id="flow-steps-title">Steps</h2>
        <span class="visually-hidden" role="status">
          {said}
        </span>
      </div>
      {steps.length === 0 ? <p class="view__note">No steps yet. Walk through shows one step at a time, with its screen.</p> : null}
      {steps.length > 0 ? (
        <div class="flow-steps__columns" aria-hidden="true">
          <span>Where</span>
          <span>Uses</span>
          <span>What the person does</span>
        </div>
      ) : null}
      <ol ref={list} class="flow-steps__list" aria-label="Steps">
        {steps.map((step, at) => {
          const where = whereOf(step.text, syntax);
          const lands = drag && drag.to !== drag.from && drag.to === at ? (drag.to > drag.from ? " flow-step--after" : " flow-step--before") : "";
          return (
            <li key={at} class={`flow-step${drag?.from === at ? " flow-step--moving" : ""}${lands}${where && where.screen === current ? " flow-step--current" : ""}`}>
              <button
                type="button"
                class="flow-step__handle"
                aria-label={`Move step ${at + 1}`}
                title="Drag to move, or press the up and down arrow keys"
                onPointerDown={(e) => beginDrag(e, at)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  move(at, at + (e.key === "ArrowUp" ? -1 : 1));
                }}
              >
                <span aria-hidden="true">{at + 1}</span>
              </button>
              <WhereFields at={at} where={where} screens={screens} choose={(next) => update(at, { text: withWhere(step.text, next, syntax) }, "now")} />
              <div class="flow-step__text">
                <RefInput
                  label={`Step ${at + 1}, what the person does`}
                  value={step.text}
                  screens={screens}
                  syntax={syntax}
                  placeholder="Type @ to name a screen"
                  problem={isEmptyStep(step) ? "Say what the person does, or remove the step. The steps are saved once this has words." : problems.get(at)}
                  onInput={(text) => update(at, { text }, "idle")}
                />
              </div>
              <button type="button" class="tb-btn tb-btn--small flow-step__remove" aria-label={`Remove step ${at + 1}`} title="Remove this step" onClick={() => {
                setBlank(null);
                change(steps.filter((_, i) => i !== at), "now");
              }}>
                <Icon name="close" />
              </button>
              <div class="flow-step__otherwise">
                {(blank === at ? [...step.branches, ""] : step.branches).map((branch, n) => (
                  <div key={n} class="flow-step__branch">
                    <span aria-hidden="true">Otherwise</span>
                    <RefInput
                      label={`Step ${at + 1}, otherwise ${n + 1}`}
                      value={branch}
                      screens={screens}
                      syntax={syntax}
                      placeholder="If the code is wrong, it says so"
                      onInput={(text) => {
                        if (n === step.branches.length) setBlank(null);
                        update(at, { branches: n === step.branches.length ? [...step.branches, text] : step.branches.map((b, i) => (i === n ? text : b)) }, "idle");
                      }}
                    />
                    <button
                      type="button"
                      class="tb-btn tb-btn--small"
                      aria-label={`Remove otherwise ${n + 1} from step ${at + 1}`}
                      title="Remove this"
                      onClick={() => (n === step.branches.length ? setBlank(null) : update(at, { branches: step.branches.filter((_, i) => i !== n) }, "now"))}
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  class="link-button flow-step__add"
                  aria-label={`Add otherwise to step ${at + 1}`}
                  onClick={() => {
                    focusNext.current = { at, part: "otherwise" };
                    setBlank(at);
                  }}
                >
                  Add otherwise
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <div class="flow-steps__actions">
        <button type="button" class="button button--small" onClick={add}>
          Add step
        </button>
        {canWrite ? (
          <button type="button" class="button button--small" onClick={() => change(stepsFromPath(path, flow.entry), "now")}>
            Write the steps from the flow
          </button>
        ) : null}
      </div>
    </section>
  );
}

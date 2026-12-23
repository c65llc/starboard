// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Play: the screens as a clickable prototype. It starts on a screen in its
// first state; a region's to, and its on entries, do what they say (go to a
// screen, open one, go back, switch state), carried by the linked design
// system's transition tokens. Reduce motion plays the tokens' reduced values
// (theme mode motion: reduced) when the design system has them, and cuts
// when it does not. Nothing is written: Play only reads the project.

import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Model, Motion, RegionBox, Screen, Theme } from "@c65llc/starboard-core";

import { dataUrl } from "../components/Wireframe.tsx";
import { getCore } from "../core.ts";
import { actionsOf, afterDelay, apply, easingOf, FrameMotion, keyOf, matchesKey, motionInUse, movementOf, transitionFor } from "../play/engine.ts";
import type { Frame, LoadedMotion, Movement, PlayAction } from "../play/engine.ts";
import { hrefFor, replaceRoute } from "../router.ts";
import { triggerWords } from "../screens/words.ts";
import { wireframeZoom, zoomStyle } from "../zoom.ts";
import { InSidebar } from "../components/Slots.tsx";
import { ZoomControl } from "../components/ZoomControl.tsx";
import type { Route } from "../router.ts";
import { formFactorOf } from "../screens/editor.ts";
import { wireframeTheme } from "../state/theme.ts";
import { app } from "../store.ts";
import "./play.css";

type Drawn = { key: string; src: string; width: number; height: number; boxes: RegionBox[] } | { key: string; error: string };

/** describe says what a does, for its button. */
export function describe(a: PlayAction): string {
  const into = a.state ? ` in ${a.state}` : "";
  switch (a.action) {
    case "navigate":
      return `go to ${a.to ?? "?"}${into}`;
    case "open":
      return `open ${a.to ?? "?"}${into}`;
    case "back":
      return "go back";
    case "dismiss":
      return "dismiss";
    case "set-state":
      return `switch to ${a.state ?? "?"}`;
    case "reveal":
      return `reveal ${a.target ?? "?"}`;
    case "scroll-to":
      return `scroll to ${a.target ?? "?"}`;
  }
  return a.action;
}

/** prefersReducedMotion is the system's reduced-motion setting, false where it cannot be read. */
function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** usePlayMotion is the transitions Play animates with for the theme showing, reduced when asked and the design system can. */
function usePlayMotion(reduce: boolean): { motion: Motion | null; cut: boolean } {
  const files = app.files.value;
  const themeKey = wireframeTheme.key.value;
  const [loaded, setLoaded] = useState<LoadedMotion | null>(null);
  useEffect(() => {
    let live = true;
    const base = wireframeTheme.theme.peek();
    const theme: Theme | undefined = reduce ? { modes: { ...(base?.modes ?? {}), motion: "reduced" } } : (base ?? undefined);
    getCore()
      .playMotion(files, theme)
      .then((m) => live && setLoaded({ motion: m, reduced: reduce }))
      .catch(() => live && setLoaded(null));
    return () => {
      live = false;
    };
  }, [files, reduce, themeKey]);
  return motionInUse(loaded, reduce);
}

function Stage({ model, start, onScreen }: { model: Model; start: Screen; onScreen(id: string): void }) {
  const files = app.files.value;
  const screens = useMemo(() => new Map(model.screens.map((s) => [s.id, s])), [model.screens]);
  const [stack, setStack] = useState<Frame[]>([{ screen: start.id, state: "" }]);
  const [note, setNote] = useState("");
  const [reduce, setReduce] = useState(prefersReducedMotion);
  const { motion, cut } = usePlayMotion(reduce);
  const top = stack[stack.length - 1] ?? { screen: start.id, state: "" };
  const screen = screens.get(top.screen);
  // The address and the window's header follow the prototype, so a reload or a copied link opens the screen in front of the reader.
  useEffect(() => onScreen(top.screen), [top.screen]);
  const [factor, setFactor] = useState(() => formFactorOf(start));
  const formFactor = screen && screen.formFactors.includes(factor) ? factor : (screen?.formFactors[0] ?? "");
  const key = `${top.screen}\u0000${top.state}\u0000${formFactor}`;
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const themeKey = wireframeTheme.key.value;
  const image = useRef<HTMLDivElement>(null);
  // The movement the next drawing comes in with, set as an action changes the stack.
  const pending = useRef<{ key: string; movement: Movement; duration: number; delay: number; easing: string } | null>(null);
  const frameMotion = useRef(new FrameMotion());

  // Asked for less motion mid-movement, the frame cuts to its end now.
  useEffect(() => {
    if (cut || reduce) frameMotion.current.stop();
  }, [cut, reduce]);
  useEffect(() => () => frameMotion.current.stop(), []);

  useEffect(() => {
    let live = true;
    if (!screen || !formFactor) return;
    getCore()
      .renderLayout(files, top.screen, formFactor, wireframeTheme.theme.peek() ?? undefined, top.state || undefined)
      .then((r) => live && setDrawn({ key, src: dataUrl(r.svg), width: r.width, height: r.height, boxes: r.regions }))
      .catch((err: unknown) => live && setDrawn({ key, error: err instanceof Error ? err.message : String(err) }));
    return () => {
      live = false;
    };
  }, [files, top.screen, top.state, formFactor, key, themeKey, screen]);

  // The new drawing comes in the way its action moves, once it is on the page.
  useEffect(() => {
    const p = pending.current;
    if (!p || !drawn || drawn.key !== p.key || "error" in drawn) return;
    pending.current = null;
    if (image.current) frameMotion.current.play(image.current, p.movement, { duration: p.duration, delay: p.delay, easing: p.easing, fill: "backwards" });
    // A frame identical to the last needs no new drawing, so entering it must start its movement too.
  }, [drawn, top]);

  const actions = useMemo(() => (screen && formFactor ? actionsOf(screen, formFactor, top.state) : []), [screen, formFactor, top.state]);

  const act = (a: PlayAction) => {
    const out = apply(stack, a, screens);
    if (out.note !== undefined) {
      setNote(out.note);
      return;
    }
    const next = out.stack[out.stack.length - 1];
    if (!next || !out.from) return;
    // A movement still playing belongs to the frame this action leaves.
    frameMotion.current.stop();
    const back = a.action === "back" || a.action === "dismiss";
    const moving = screens.get(back ? out.from.screen : next.screen);
    const presentation = a.action === "set-state" ? "" : (moving?.presentation ?? "");
    const t = cut ? null : transitionFor(a, presentation, motion);
    const nextScreen = screens.get(next.screen);
    const nextFactor = nextScreen && nextScreen.formFactors.includes(factor) ? factor : (nextScreen?.formFactors[0] ?? "");
    pending.current = t && t.duration + t.delay > 0
      ? { key: `${next.screen}\u0000${next.state}\u0000${nextFactor}`, movement: movementOf(a.action, moving?.presentation ?? ""), duration: t.duration, delay: t.delay, easing: easingOf(t) }
      : null;
    setStack(out.stack);
    const title = nextScreen?.title || next.screen;
    setNote(next.state ? `${title}, in ${next.state}` : title);
  };
  const actRef = useRef(act);
  actRef.current = act;

  // key: triggers act on their key.
  useEffect(() => {
    const keyed = actions.filter((a) => keyOf(a.trigger) !== "");
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable=true]"))) return;
      const hit = keyed.find((a) => matchesKey(keyOf(a.trigger), e));
      if (!hit) return;
      e.preventDefault();
      actRef.current(hit);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [actions]);

  // An after: delay counts from when the frame's drawing is on the page, so the frame shows for all of it.
  // It restarts for each frame entered, even one showing the same screen and state as the last.
  // A delay naming a duration token waits for the design system's tokens, resolved for the motion setting showing.
  const isFrameDrawn = drawn !== null && drawn.key === key && !("error" in drawn);
  const durations = motion?.durations;
  useEffect(() => {
    if (!isFrameDrawn) return;
    const timers = actions.flatMap((a) => {
      const ms = afterDelay(a.trigger, durations);
      return ms === null ? [] : [setTimeout(() => actRef.current(a), ms)];
    });
    return () => timers.forEach(clearTimeout);
  }, [actions, isFrameDrawn, top, durations]);

  // Each region a tap acts on gets a hotspot over its box: its first tap action.
  const hotspots = useMemo(() => {
    if (!drawn || drawn.key !== key || "error" in drawn) return [];
    const byRegion = new Map<string, PlayAction>();
    for (const a of actions) if (a.trigger === "tap" && a.source === a.region && !byRegion.has(a.region)) byRegion.set(a.region, a);
    return drawn.boxes.flatMap((box) => {
      const a = box.shown ? byRegion.get(box.path) : undefined;
      return a ? [{ box, action: a }] : [];
    });
  }, [drawn, key, actions]);

  const title = screen?.title || top.screen;
  const zoom = wireframeZoom.value;
  return (
    <>
      <div class="play__head">
        <h1>
          Play · {title}
          {top.state ? <span class="play__state"> · {top.state}</span> : null}
        </h1>
        <div class="play__controls">
          <button type="button" class="button button--small" disabled={stack.length < 2} onClick={() => act({ trigger: "tap", action: "back", source: "", region: "", label: "Back" })}>
            Back
          </button>
          <button type="button" class="button button--small" disabled={stack.length < 2 && !top.state} onClick={() => { pending.current = null; setStack([{ screen: start.id, state: "" }]); setNote(`Restarted on ${start.title || start.id}`); }}>
            Restart
          </button>
          {screen && screen.formFactors.length > 1 ? (
            <label class="play__select">
              Form factor
              <select value={formFactor} onChange={(e) => setFactor((e.currentTarget as HTMLSelectElement).value)}>
                {screen.formFactors.map((ff) => <option key={ff} value={ff}>{ff}</option>)}
              </select>
            </label>
          ) : null}
          <ZoomControl />
          <label class="play__check">
            <input type="checkbox" checked={reduce} onChange={(e) => setReduce((e.currentTarget as HTMLInputElement).checked)} />
            Reduce motion
          </label>
          <a class="button button--small" href={hrefFor({ name: "screens", screen: top.screen })}>Edit screen</a>
        </div>
      </div>
      <p class="play__status" role="status" aria-live="polite" aria-atomic="true">{note}</p>
      <div class="play__body">
        <div class="play__stage">
          {!screen ? (
            <p class="view__note">There is no screen {top.screen} in this project.</p>
          ) : !formFactor ? (
            <p class="view__note">{top.screen} is on no form factor, so there is nothing to draw.</p>
          ) : drawn && drawn.key === key && "error" in drawn ? (
            <p class="view__note">The screen could not be drawn: {drawn.error}</p>
          ) : drawn && "src" in drawn ? (
            <div class="play__frame" ref={image} data-fixed-zoom={zoom === undefined ? undefined : ""} style={{ aspectRatio: `${drawn.width} / ${drawn.height}`, ...zoomStyle(drawn.width, drawn.height, zoom) }}>
              <img class="play__image" src={drawn.src} alt={`${title} on ${formFactor}${top.state ? ` in ${top.state}` : ""}`} />
              {hotspots.map(({ box, action }) => (
                <button
                  key={box.path}
                  type="button"
                  class="play__hotspot"
                  style={{ left: `${(box.x / drawn.width) * 100}%`, top: `${(box.y / drawn.height) * 100}%`, width: `${(box.w / drawn.width) * 100}%`, height: `${(box.h / drawn.height) * 100}%` }}
                  aria-label={`${action.label}: ${describe(action)}`}
                  onClick={() => act(action)}
                />
              ))}
            </div>
          ) : (
            <p class="view__note">Drawing the screen…</p>
          )}
        </div>
        <section class="play__actions" aria-labelledby="play-actions">
          <h2 id="play-actions">On this screen</h2>
          {actions.length === 0 ? (
            <p class="view__note">Nothing here leads anywhere. In Edit screen, choose a region and set where it navigates, or add an interaction.</p>
          ) : (
            <ul>
              {actions.map((a, i) => (
                <li key={`${a.source}\u0000${i}`}>
                  <button type="button" class="play__action" onClick={() => act(a)}>
                    <span class="play__label">{a.label}</span> <span class="play__trigger">{triggerWords(a.trigger, durations)}</span> {describe(a)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

export function Play({ route }: { route: Route }) {
  const model = app.model.value;
  const id = route.name === "play" ? route.screen : "";
  // Where this run started, and where it has got to: only an address that is neither starts another.
  const run = useRef({ start: id, at: id, n: 0 });
  if (id !== run.current.at) run.current = { start: id, at: id, n: run.current.n + 1 };
  const start = model?.screens.find((s) => s.id === run.current.start);
  const follow = (screen: string) => {
    if (route.name !== "play" || screen === run.current.at) return;
    run.current.at = screen;
    replaceRoute({ ...route, screen });
  };
  return (
    <main id="main" class="play">
      <InSidebar>
        <nav class="play__screens" aria-label="Play from">
          <h2 class="src-head">Play from</h2>
          <ul>
            {(model?.screens ?? []).map((s) => (
              <li key={s.id}>
                <a class="src-row" href={hrefFor({ name: "play", screen: s.id })} aria-current={s.id === id ? "page" : undefined}>
                  {s.title || s.id}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </InSidebar>
      {!model ? (
        <p class="view__note">Reading the project…</p>
      ) : !start ? (
        <>
          <h1>Play</h1>
          <p class="view__note">There is no screen {id} in this project to play from.</p>
        </>
      ) : (
        <Stage key={run.current.n} model={model} start={start} onScreen={follow} />
      )}
    </main>
  );
}

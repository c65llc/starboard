// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The request/response/restart logic, independent of how the worker is
// hosted: the browser's module Worker (index.ts) and Node's
// worker_threads worker (node.ts) are both a TransportFactory.

import type { FnName, FromWorker, ToWorker } from "./protocol.ts";
import type {
  AgentCatalog,
  AgentResult,
  EditOp,
  EditResult,
  Files,
  FixResult,
  LintResult,
  Model,
  Motion,
  RenderLayout,
  RenderReq,
  RenderResult,
  ScopeResult,
  SceneDocument,
  Theme,
  Walk,
} from "./types.ts";

/** Starboard's core, each call answered by starboard.wasm in a worker. */
export interface StarboardCore {
  /** Canonical starter files for the selected platforms; pure, writes nothing. Empty means the CLI default. */
  init(platforms?: string[]): Promise<Files>;
  /** Lint as `starboard lint` does; strict also fails on warnings. */
  lint(files: Files, strict?: boolean): Promise<LintResult>;
  /** The files `starboard fmt` would rewrite, in canonical form. */
  format(files: Files): Promise<Record<string, string>>;
  /** Every file `starboard generate` writes. */
  generate(files: Files): Promise<Record<string, string>>;
  /** What `starboard lint --fix` would write and remove. */
  fix(files: Files): Promise<FixResult>;
  /**
   * The SVG wireframe `starboard render` prints; "" formFactor is the
   * screen's first. With region, that region is outlined, as a walkthrough
   * step's is, without a step badge. With state, one of the screen's
   * states, only the regions in that state are drawn; none is its first.
   */
  render(files: Files, screen: string, formFactor: string, region?: string, theme?: Theme, state?: string): Promise<string>;
  /**
   * Draws every request from one load of the project, in request order. A
   * screen that fails has its own error and an empty svg; the rest still
   * draw. "" formFactor is the screen's first.
   */
  renderMany(files: Files, reqs: RenderReq[], theme?: Theme): Promise<RenderResult[]>;
  /**
   * render's svg plus each region's path and bounds, for a canvas laid over
   * the wireframe; "" formFactor is the screen's first. With state, the
   * screen is drawn in it, as render draws it, and a region it hides has
   * shown false.
   */
  renderLayout(files: Files, screen: string, formFactor: string, theme?: Theme, state?: string): Promise<RenderLayout>;
  /**
   * The SVG of widget (an ID under widgets: in screens.yaml) drawn on its
   * own, as `starboard render --widget` prints it: no device frame, its root
   * as tall as it needs, in theme as render draws (none: the neutral wireframe).
   */
  renderWidget(files: Files, widget: string, theme?: Theme): Promise<string>;
  /** Standalone widget SVG plus canonical region paths/bounds, with the same theme and errors as renderWidget. */
  renderWidgetLayout(files: Files, widget: string, theme?: Theme): Promise<RenderLayout>;
  /** Resolved screen scene in theme; an empty formFactor selects the screen's first. Rejects with core's actionable render errors. */
  scene(files: Files, screen: string, formFactor: string, theme?: Theme): Promise<SceneDocument>;
  /** Standalone widget scene with shared references and token provenance. Rejects with renderWidget's errors. */
  widgetScene(files: Files, widget: string, theme?: Theme): Promise<SceneDocument>;
  /** The screens and flows, as far as they loaded. */
  model(files: Files): Promise<Model>;
  /**
   * The flow (its file's stem) as a storyboard on formFactor, drawn in theme
   * as render draws (none: the neutral wireframe).
   */
  walkthrough(files: Files, flow: string, formFactor: string, theme?: Theme): Promise<Walk>;
  /**
   * What Play animates with: the design system's transition tokens resolved
   * for theme (none: its base modes; mode motion: reduced asks for less
   * motion), design.transitions, and whether a reduced motion mode exists.
   */
  playMotion(files: Files, theme?: Theme): Promise<Motion>;
  /** Applies ops in order; returns the changed files and the lint of the result. */
  edit(files: Files, ops: EditOp[]): Promise<EditResult>;
  /**
   * Points widget's style picks at the tokens its design system declared for
   * it (airframe widget declare) and sets its tokens; returns what edit does.
   * files must hold the design system's contract.
   */
  linkWidget(files: Files, widget: string): Promise<EditResult>;
  /**
   * Which of a folder's files the project uses, so a host reads only those.
   * files is the folder as listed: starboard.yaml read, the rest present
   * with or without contents.
   */
  scope(files: Files): Promise<ScopeResult>;
  /** The agent chat panel's tools: the MCP server's, less starboard_generate. */
  agentTools(): Promise<AgentCatalog>;
  /**
   * Runs one of agentTools' tools on files, as the MCP server would on a
   * folder, and returns its result and the files it would change. Nothing
   * is written. A tool that fails is a result with isError, not a rejection.
   */
  agentCall(files: Files, name: string, args: unknown): Promise<AgentResult>;
  /** Stops the worker and rejects what is in flight; a later call starts a new one. */
  close(): void;
}

/** Core refused the call, such as for an unknown screen; the worker is fine. */
export class StarboardError extends Error {
  override name = "StarboardError";
}

/** The worker died, failed to load the module, or the module exited; the call never finished. */
export class StarboardCrashError extends Error {
  override name = "StarboardCrashError";
}

/** What a transport reports back to the client. */
export interface TransportEvents {
  message(msg: FromWorker): void;
  /** The worker is unusable: it errored, exited, or could not start. */
  crash(error: Error): void;
}

/** A started worker; the factory has already sent it its InitMessage. */
export interface Transport {
  post(msg: ToWorker): void;
  terminate(): void;
}

export type TransportFactory = (events: TransportEvents) => Transport;

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

export interface ClientOptions {
  /**
   * How long, in ms, a worker with calls in flight may go without sending
   * anything before it is taken for hung and treated as crashed. 0 turns
   * the watchdog off.
   *
   * The module runs each call synchronously, so it cannot report progress
   * mid-call; silence is the only sign of a hang, and the wait has to
   * outlast the slowest real call. So: the watchdog is not armed until a
   * worker has answered once (fetching and compiling the module, however
   * slow the link, never trips it); the wait restarts on every reply (a
   * queue of slow calls is not cut short); and the default is ten minutes,
   * far past any lint or edit of a real project, so only a module that has
   * stopped is caught.
   */
  timeoutMs?: number;
}

/** The default ClientOptions.timeoutMs: ten minutes. */
export const DEFAULT_TIMEOUT_MS = 600_000;

/** The JSON of each frozen project sent, as one save asks core several things of the same files. */
const encodedFiles = new WeakMap<object, string>();

/**
 * encode is args as JSON. Encoding a large project takes tens of ms, so
 * files that cannot change (frozen; their texts are strings) are encoded once.
 */
function encode(args: Record<string, unknown>): string {
  const { files, ...rest } = args;
  if (typeof files !== "object" || files === null || !Object.isFrozen(files)) return JSON.stringify(args);
  let text = encodedFiles.get(files);
  if (text === undefined) {
    text = JSON.stringify(files);
    encodedFiles.set(files, text);
  }
  const others = JSON.stringify(rest);
  return others === "{}" ? `{"files":${text}}` : `{"files":${text},${others.slice(1)}`;
}

/**
 * createClient returns a StarboardCore over workers from spawn. It starts
 * one on the first call, gives every call the next id and settles it with
 * the reply of that id. When the worker crashes, or, once its module is
 * up, goes silent for timeoutMs with calls in flight, it is terminated, every call in flight
 * is rejected with StarboardCrashError, and the next call starts a fresh
 * worker. Events from a replaced worker are ignored.
 */
export function createClient(spawn: TransportFactory, opts: ClientOptions = {}): StarboardCore {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // The live worker's slot; a replaced worker's events find it changed.
  // loaded: the worker has answered once, so its module is up and the watchdog may run.
  let current: { transport?: Transport; loaded?: boolean } | undefined;
  const pending = new Map<number, Pending>();
  let nextId = 1;
  let watchdog: ReturnType<typeof setTimeout> | undefined;

  /** watch (re)starts the wait for the worker while calls are in flight, and stops it otherwise. */
  function watch(): void {
    clearTimeout(watchdog);
    watchdog = undefined;
    const slot = current;
    if (timeoutMs <= 0 || pending.size === 0 || !slot?.loaded) return;
    watchdog = setTimeout(() => {
      if (current !== slot) return;
      const error = new Error(`no reply in ${timeoutMs} ms`);
      stop(new StarboardCrashError(`starboard core crashed: ${error.message}`, { cause: error }));
    }, timeoutMs);
  }

  function stop(error: Error): void {
    current?.transport?.terminate();
    current = undefined;
    const calls = [...pending.values()];
    pending.clear();
    watch();
    for (const call of calls) call.reject(error);
  }

  function worker(): Transport {
    if (current?.transport) return current.transport;
    const slot: { transport?: Transport; loaded?: boolean } = {};
    const live = () => current === slot;
    const crash = (error: Error) => {
      if (live()) stop(new StarboardCrashError(`starboard core crashed: ${error.message}`, { cause: error }));
    };
    current = slot; // before spawn, so an event it sends synchronously counts
    try {
      slot.transport = spawn({
        message(msg) {
          if (!live()) return;
          slot.loaded = true;
          if (msg.type === "crash") {
            crash(new Error(msg.error));
            return;
          }
          const call = pending.get(msg.id);
          if (!call) return;
          pending.delete(msg.id);
          watch();
          if (msg.ok) call.resolve(msg.value);
          else call.reject(new StarboardError(msg.error));
        },
        crash,
      });
    } catch (err) {
      if (live()) current = undefined;
      throw err;
    }
    if (!live()) {
      slot.transport.terminate(); // it crashed while starting; stop could not reach it
      throw new StarboardCrashError("starboard core crashed while starting");
    }
    return slot.transport;
  }

  function call<T>(fn: FnName, args: Record<string, unknown>): Promise<T> {
    let arg: string;
    try {
      arg = encode(args);
    } catch (err) {
      return Promise.reject(new StarboardError(`${fn}: the arguments cannot be encoded as JSON`, { cause: err }));
    }
    return new Promise<T>((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      try {
        worker().post({ type: "call", id, fn, arg });
        if (pending.size === 1) watch(); // the first in flight; later ones wait on the replies before them
      } catch (err) {
        pending.delete(id);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  return {
    init: (platforms = []) => call("init", { platforms }),
    lint: (files, strict = false) => call("lint", { files, strict }),
    format: (files) => call("format", { files }),
    generate: (files) => call("generate", { files }),
    fix: (files) => call("fix", { files }),
    renderMany: (files, reqs, theme) => call("renderMany", theme ? { files, requests: reqs, theme } : { files, requests: reqs }),
    renderLayout: (files, screen, formFactor, theme, state) =>
      call("renderLayout", { files, screen, formFactor, ...(theme ? { theme } : {}), ...(state ? { state } : {}) }),
    renderWidget: (files, widget, theme) => call("renderWidget", theme ? { files, widget, theme } : { files, widget }),
    renderWidgetLayout: (files, widget, theme) => call("renderWidgetLayout", theme ? { files, widget, theme } : { files, widget }),
    scene: (files, screen, formFactor, theme) => call("scene", theme ? { files, screen, formFactor, theme } : { files, screen, formFactor }),
    widgetScene: (files, widget, theme) => call("widgetScene", theme ? { files, widget, theme } : { files, widget }),
    render: (files, screen, formFactor, region, theme, state) =>
      call("render", { files, screen, formFactor, ...(region ? { region } : {}), ...(theme ? { theme } : {}), ...(state ? { state } : {}) }),
    model: (files) => call("model", { files }),
    playMotion: (files, theme) => call("playMotion", theme ? { files, theme } : { files }),
    walkthrough: (files, flow, formFactor, theme) =>
      call("walkthrough", theme ? { files, flow, formFactor, theme } : { files, flow, formFactor }),
    edit: (files, ops) => call("edit", { files, ops }),
    linkWidget: (files, widget) => call("linkWidget", { files, widget }),
    scope: (files) => call("scope", { files }),
    agentTools: () => call("agentTools", {}),
    agentCall: (files, name, args) => call("agentCall", { files, name, args: args ?? {} }),
    close: () => stop(new Error("starboard core closed")),
  };
}

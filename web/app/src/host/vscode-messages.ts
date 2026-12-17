// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The messages between the VS Code extension and the app in its panel
// (embed.tsx), and the guards each side reads them through. Both sides
// import this file, so the two agree on one shape. A message that is not
// one of these, or that names a path other than a clean project-relative
// one, is refused before anything acts on it.
//
// The page asks; the extension answers with a reply of the same id: the
// project's files (its WorkspaceHost, unsaved buffers laid over the disk),
// one file's text, a stamp, a write (through applyCoreResult), or a core
// call answered by the extension's own core for the project, so the panel
// and the editor read one model and the page runs no WebAssembly. A core
// call's files are checked here for their shape alone: the extension
// ignores them and passes core its own read of the project, but for
// lint's draft of a flow file the extension read (the flow editor's
// unsaved text). The extension also tells the page when the project
// changed (reload), saying when a file was made or deleted, which a check
// of the files the page read cannot see; and, when it refused a write, to
// read the project afresh (reread), since the change the page kept to save
// again can never be written.

import { checkPath } from "./host.ts";

/**
 * The core calls the page may make: those web/app makes (state.ts's model,
 * lint, edit and fix; the wireframes' render; the gallery's thumbnails,
 * renderMany; the screen editor's renderLayout; the library's widget
 * thumbnails, renderWidget; the walkthrough; the
 * screen editor's scope, which finds screens.yaml; and the canvas's
 * dryEdit, an edit asked only to learn whether core allows it, whose
 * result the page may never write). No other.
 */
export const CORE_FNS = ["model", "lint", "edit", "linkWidget", "dryEdit", "previewWidget", "fix", "render", "renderMany", "renderLayout", "renderWidget", "renderWidgetLayout", "scene", "widgetScene", "walkthrough", "scope", "playMotion"] as const;
export type CoreFn = (typeof CORE_FNS)[number];

/** The most wireframes one renderMany call may ask for: the gallery asks for 12 (THUMB_BATCH). */
export const MAX_RENDER_REQUESTS = 64;

/** The most bytes of text one write may carry, all its files together. */
export const MAX_WRITE_BYTES = 4 * 1024 * 1024;
/**
 * The most text, in UTF-16 code units, a core call's files may hold
 * together: far past any real project, and counted without encoding it.
 */
export const MAX_CORE_CHARS = 64 * 1024 * 1024;

/** What the panel's page gives the bundle, as JSON in its #app element's data-embed. */
export interface EmbedConfig {
  /** The route the panel opens on: #/screens/<id>, #/flows/<id>, #/map or #/map/<id>. */
  route: string;
  /** The project folder's name, shown in the header. */
  name: string;
  /** Set only under the integration tests (STARBOARD_PANEL_TEST): turns on the test-only messages. */
  test?: boolean;
}

// ---------------------------------------------------------------------
// Page → extension.

export type Request =
  | { type: "readAll"; id: number }
  | { type: "read"; id: number; path: string }
  | { type: "stat"; id: number; path: string }
  /**
   * changes is each file's new text, or null to delete it: exactly the
   * files of one edit or fix result the extension gave this page.
   */
  | { type: "write"; id: number; changes: Record<string, string | null> }
  /** Exact renderer text and a basename hint; the extension alone chooses a destination. */
  | { type: "exportSvg"; id: number; filename: string; svg: string }
  | { type: "core"; id: number; fn: CoreFn; args: unknown[] };

export type RequestType = Request["type"];

export type ToExtension =
  | Request
  /**
   * Test-only: what the view shows: its h1, its tabs' labels, how many
   * screens the app map draws, the notice ("" for none), and the IDs of
   * the flows the page's model holds, as the flow list shows them.
   */
  | { type: "rendered"; heading: string; tabs: string[]; nodes: number; thumbs: number; notice: string; flows: string[] }
  /** Test-only: the outcome of a test-apply, a test-fix, a test-lint or a test-history ("nothing" for an undo or redo with none to do). */
  | { type: "applied"; outcome: string };

// ---------------------------------------------------------------------
// Extension → page.

export type Reply =
  | { type: "reply"; id: number; ok: true; value: unknown }
  | { type: "reply"; id: number; ok: false; error: string; name: string };

export type FromExtension =
  | Reply
  /**
   * The project changed (a file, or a buffer typed in): check it again.
   * fileSetChanged says a file was made, deleted or renamed since the
   * page last read the project: then the page reads it again.
   */
  | { type: "reload"; fileSetChanged?: true }
  /**
   * A write was refused (reason is why): read the project afresh, dropping
   * the change kept to save again, and say why. A reload would only check
   * what changed, and a refusal changes nothing.
   */
  | { type: "reread"; reason: string }
  /** Test-only: apply these ops through the app's state, as a form's change would. */
  | { type: "test-apply"; ops: Record<string, unknown>[] }
  /** Test-only: exercise the actual widget dialog, with fixed actions and named fields. */
  | { type: "test-export-svg" }
  | { type: "test-widget"; action: "open" | "preview" | "create" | "cancel" | "remove-open" | "remove" | "remove-cancel"; fields: { id: string; title: string; purpose: string } }
  /** Test-only: run Fix through the app's state, as the lint panel's Fix button does. */
  | { type: "test-fix" }
  /** Test-only: lint flow's editor holding body, unsaved, as the flow editor does as it is typed in. */
  | { type: "test-lint"; flow: string; body: string }
  /** Test-only: the screen editor's history: an edit of ops it records, as the canvas's are, or its Undo or Redo. */
  | { type: "test-history"; action: "edit" | "undo" | "redo"; ops?: Record<string, unknown>[] };

/** What readAll answers: the files, the content root, and the paths listed by name only. */
export interface ReadAllResult {
  files: Record<string, string>;
  content: string;
  listedOnly: string[];
}

// ---------------------------------------------------------------------
// The guards.

/** A guard's verdict: the message, typed, or why it was refused. */
export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const refuse = (error: string): { ok: false; error: string } => ({ ok: false, error });

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v);
}

function isId(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

/** isPath reports whether v is a clean project-relative slash path (host.ts's checkPath). */
export function isPath(v: unknown): v is string {
  if (typeof v !== "string") return false;
  try {
    checkPath(v);
    return true;
  } catch {
    return false;
  }
}

/** isFiles reports whether v is project-relative paths to text. */
function isFiles(v: unknown): v is Record<string, string> {
  return isObject(v) && Object.entries(v).every(([k, t]) => isPath(k) && typeof t === "string");
}

const isString = (v: unknown): v is string => typeof v === "string";

/** isState reports whether v is a screen state's name as core accepts it (registry.StatePattern): a lowercase letter, then lowercase letters, digits and hyphens. */
const isState = (v: unknown): v is string => isString(v) && /^[a-z][a-z0-9-]*$/.test(v);

/** isThemeOrNone reports whether v is a theme, or null for none: a call with a state sends null for a theme it lacks. */
const isThemeOrNone = (v: unknown): boolean => v === null || isTheme(v);

/** isRenderReq reports whether v is a renderMany request: a screen, a form factor and, optionally, a state ("" for the first), and nothing else. */
function isRenderReq(v: unknown): boolean {
  if (!isObject(v)) return false;
  const keys = Object.keys(v);
  if (!isString(v["screen"]) || !isString(v["formFactor"])) return false;
  if (keys.length === 2) return true;
  return keys.length === 3 && "state" in v && (v["state"] === "" || isState(v["state"]));
}

/** MAX_THEME_AXES and MAX_THEME_NAME bound a theme's modes: a design system has a few axes with short names. */
export const MAX_THEME_AXES = 8;
export const MAX_THEME_NAME = 64;

/** isTheme reports whether v is a theme: {modes} and nothing else, at most MAX_THEME_AXES string values under names of at most MAX_THEME_NAME. */
function isTheme(v: unknown): boolean {
  if (!isObject(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== 1 || keys[0] !== "modes") return false;
  const modes = v["modes"];
  if (!isObject(modes)) return false;
  const axes = Object.entries(modes);
  return axes.length <= MAX_THEME_AXES && axes.every(([name, value]) => name.length >= 1 && name.length <= MAX_THEME_NAME && isString(value) && value.length <= MAX_THEME_NAME);
}

/** coreFilesTooBig reports whether a core call's files hold more than MAX_CORE_CHARS of text together. */
function coreFilesTooBig(files: Record<string, string>): boolean {
  let n = 0;
  for (const [k, t] of Object.entries(files)) {
    n += k.length + t.length;
    if (n > MAX_CORE_CHARS) return true;
  }
  return false;
}

/** checkCoreArgs checks a core call's arguments: the project's files first, then that call's own. */
function checkCoreArgs(fn: CoreFn, args: unknown[]): string | undefined {
  const files = args[0];
  if (!isFiles(files)) return `${fn} takes the project's files first`;
  if (coreFilesTooBig(files)) return `the files are over ${MAX_CORE_CHARS} characters`;
  const rest = args.slice(1);
  switch (fn) {
    case "model":
    case "fix":
    case "scope":
      return rest.length === 0 ? undefined : `${fn} takes only the project's files`;
    case "lint":
      return rest.length === 0 || (rest.length === 1 && typeof rest[0] === "boolean") ? undefined : "lint takes the files and strict";
    case "linkWidget":
      return rest.length === 1 && isString(rest[0]) && rest[0].length > 0 && rest[0].length <= 4096
        ? undefined
        : "linkWidget takes the files and a widget ID of 1 to 4096 characters; choose a widget and retry";
    case "edit":
    case "dryEdit":
      return rest.length === 1 && Array.isArray(rest[0]) && rest[0].every(isObject) ? undefined : `${fn} takes the files and a list of ops`;
    case "previewWidget":
      return (rest.length === 2 || (rest.length === 3 && isTheme(rest[2]))) &&
        Array.isArray(rest[0]) && rest[0].every(isObject) && isString(rest[1]) && rest[1] !== ""
        ? undefined
        : "previewWidget takes the files, a list of ops, a widget and an optional theme";
    case "render":
      return (rest.length >= 2 && rest.length <= 3 && rest.every(isString)) || (rest.length === 4 && rest.slice(0, 3).every(isString) && isTheme(rest[3])) ||
        (rest.length === 5 && rest.slice(0, 3).every(isString) && isThemeOrNone(rest[3]) && isState(rest[4]))
        ? undefined
        : "render takes the files, a screen, a form factor, a region, a theme and a state";
    case "renderLayout":
      return (rest.length === 2 && rest.every(isString)) || (rest.length === 3 && isString(rest[0]) && isString(rest[1]) && isTheme(rest[2])) ||
        (rest.length === 4 && isString(rest[0]) && isString(rest[1]) && isThemeOrNone(rest[2]) && isState(rest[3]))
        ? undefined
        : "renderLayout takes the files, a screen, a form factor, a theme and a state";
    case "scene":
      return (rest.length === 2 && rest.every(isString)) || (rest.length === 3 && isString(rest[0]) && isString(rest[1]) && isTheme(rest[2]))
        ? undefined
        : `${fn} takes the files, a screen, a form factor and a theme`;
    case "renderWidget":
    case "widgetScene":
    case "renderWidgetLayout":
      return (rest.length === 1 && isString(rest[0])) || (rest.length === 2 && isString(rest[0]) && isTheme(rest[1]))
        ? undefined
        : `${fn} takes the files, a widget and a theme`;
    case "renderMany":
      return (rest.length === 1 || (rest.length === 2 && isTheme(rest[1]))) &&
        Array.isArray(rest[0]) &&
        rest[0].length <= MAX_RENDER_REQUESTS &&
        rest[0].every(isRenderReq)
        ? undefined
        : `renderMany takes the files, a list of at most ${MAX_RENDER_REQUESTS} {screen, formFactor} and a theme`;
    case "playMotion":
      return rest.length === 0 || (rest.length === 1 && isTheme(rest[0])) ? undefined : "playMotion takes the files and a theme";
    case "walkthrough":
      return (rest.length === 2 && rest.every(isString)) || (rest.length === 3 && isString(rest[0]) && isString(rest[1]) && isTheme(rest[2]))
        ? undefined
        : "walkthrough takes the files, a flow, a form factor and a theme";
  }
}

/** checkWrite checks a write's changes: clean paths, text or null, within MAX_WRITE_BYTES. */
function checkWrite(changes: unknown): string | undefined {
  if (!isObject(changes)) return "a write carries changes";
  const paths = Object.keys(changes);
  if (paths.length === 0) return "a write changes at least one file";
  let bytes = 0;
  const encoder = new TextEncoder();
  for (const path of paths) {
    if (!isPath(path)) return `${JSON.stringify(path)} is not a path inside the project`;
    const text = changes[path];
    if (text === null) continue;
    if (typeof text !== "string") return `${path}: a write is text, or null to delete`;
    bytes += encoder.encode(text).length;
    if (bytes > MAX_WRITE_BYTES) return `the write is over ${MAX_WRITE_BYTES} bytes`;
  }
  return undefined;
}

/** checkSvgExport validates transport data only; it grants no renderer/file authority. */
function checkSvgExport(message: Record<string, unknown>): string | undefined {
  const allowed = ["type", "id", "filename", "svg"];
  const keys = Object.keys(message);
  if (keys.length !== allowed.length || keys.some(key => !allowed.includes(key))) {
    return "an SVG export carries only its id, filename hint and renderer text";
  }
  const filename = message["filename"];
  if (typeof filename !== "string" || filename.length > 255 || !/^[\p{L}\p{N}_-][\p{L}\p{N}._-]*\.svg$/iu.test(filename)) {
    return "an SVG export needs a safe SVG basename of at most 255 characters";
  }
  const svg = message["svg"];
  if (typeof svg !== "string" || svg.length === 0 || svg.length > MAX_CORE_CHARS) {
    return `an SVG export needs nonempty renderer text within ${MAX_CORE_CHARS} characters`;
  }
  return undefined;
}

/** checkToExtension reads a message from the page; the extension acts on nothing else. */
export function checkToExtension(msg: unknown): Checked<ToExtension> {
  if (!isObject(msg) || typeof msg["type"] !== "string") return refuse("not a message");
  const m = msg;
  const pathOf = (key: string) => (isPath(m[key]) ? undefined : `${JSON.stringify(m[key])} is not a path inside the project`);
  const withId = (check?: string): Checked<ToExtension> => {
    if (!isId(m["id"])) return refuse(`${String(m["type"])} has no id`);
    return check === undefined ? { ok: true, value: m as unknown as ToExtension } : refuse(check);
  };
  switch (m["type"]) {
    case "readAll":
      return withId();
    case "read":
    case "stat":
      return withId(pathOf("path"));
    case "write":
      return withId(checkWrite(m["changes"]));
    case "exportSvg":
      return withId(checkSvgExport(m));
    case "core": {
      const fn = m["fn"];
      if (!(CORE_FNS as readonly unknown[]).includes(fn)) return withId(`core has no call ${JSON.stringify(fn)} here`);
      const args = m["args"];
      return withId(Array.isArray(args) ? checkCoreArgs(fn as CoreFn, args) : "core's args are a list");
    }
    case "rendered":
      return typeof m["heading"] === "string" &&
        Array.isArray(m["tabs"]) &&
        m["tabs"].every(isString) &&
        isId(m["nodes"]) &&
        isId(m["thumbs"]) &&
        typeof m["notice"] === "string" &&
        Array.isArray(m["flows"]) &&
        m["flows"].every(isString)
        ? { ok: true, value: m as unknown as ToExtension }
        : refuse("rendered carries a heading, the tabs, two counts, the notice and the flows");
    case "applied":
      return typeof m["outcome"] === "string" ? { ok: true, value: m as unknown as ToExtension } : refuse("applied carries an outcome");
    default:
      return refuse(`unknown message type ${JSON.stringify(m["type"])}`);
  }
}

/** checkFromExtension reads a message from the extension; the page acts on nothing else. */
export function checkFromExtension(msg: unknown): Checked<FromExtension> {
  if (!isObject(msg) || typeof msg["type"] !== "string") return refuse("not a message");
  switch (msg["type"]) {
    case "reply": {
      if (!isId(msg["id"]) || typeof msg["ok"] !== "boolean") return refuse("a reply has an id and ok");
      if (!msg["ok"] && !(typeof msg["error"] === "string" && typeof msg["name"] === "string")) return refuse("a failed reply has an error");
      return { ok: true, value: msg as unknown as FromExtension };
    }
    case "reload":
      return { ok: true, value: msg["fileSetChanged"] === true ? { type: "reload", fileSetChanged: true } : { type: "reload" } };
    case "reread":
      return typeof msg["reason"] === "string" ? { ok: true, value: { type: "reread", reason: msg["reason"] } } : refuse("reread carries a reason");
    case "test-export-svg":
      return Object.keys(msg).length === 1 ? { ok: true, value: { type: "test-export-svg" } } : refuse("test-export-svg has no arguments");
    case "test-widget": {
      const action = msg["action"];
      const fields = msg["fields"];
      return typeof action === "string" && ["open", "preview", "create", "cancel", "remove-open", "remove", "remove-cancel"].includes(action) && isObject(fields) &&
        ["id", "title", "purpose"].every(key => typeof fields[key] === "string" && fields[key].length <= 4096)
        ? { ok: true, value: msg as unknown as FromExtension }
        : refuse("test-widget carries a fixed action and bounded string fields");
    }
    case "test-fix":
      return { ok: true, value: { type: "test-fix" } };
    case "test-lint":
      return typeof msg["flow"] === "string" && typeof msg["body"] === "string"
        ? { ok: true, value: { type: "test-lint", flow: msg["flow"], body: msg["body"] } }
        : refuse("test-lint carries a flow and a body");
    case "test-apply":
      return Array.isArray(msg["ops"]) && msg["ops"].every(isObject)
        ? { ok: true, value: msg as unknown as FromExtension }
        : refuse("test-apply carries ops");
    case "test-history": {
      const action = msg["action"];
      const ops = msg["ops"];
      if (action === "undo" || action === "redo") return { ok: true, value: { type: "test-history", action } };
      return action === "edit" && Array.isArray(ops) && ops.every(isObject)
        ? { ok: true, value: { type: "test-history", action, ops } }
        : refuse("test-history carries edit and ops, undo or redo");
    }
    default:
      return refuse(`unknown message type ${JSON.stringify(msg["type"])}`);
  }
}

/**
 * checkValue checks a successful reply's value against what its request
 * asked for, so a reply to stat is a stamp and readAll's paths are clean.
 */
export function checkValue(type: RequestType, value: unknown): Checked<unknown> {
  const ok = (good: boolean, what: string): Checked<unknown> => (good ? { ok: true, value } : refuse(`${type} did not answer ${what}`));
  switch (type) {
    case "readAll":
      return ok(
        isObject(value) &&
          isFiles(value["files"]) &&
          typeof value["content"] === "string" &&
          Array.isArray(value["listedOnly"]) &&
          value["listedOnly"].every(isPath),
        "the project's files",
      );
    case "read":
      return ok(value === null || typeof value === "string", "text");
    case "stat":
      return ok(
        value === null || (isObject(value) && typeof value["mtime"] === "number" && typeof value["size"] === "number"),
        "a stamp",
      );
    case "write":
      return ok(value === null, "that it wrote");
    case "exportSvg":
      return ok(typeof value === "boolean", "saved or cancelled");
    case "core":
      // render and renderWidget answer an SVG's text; the others an object.
      return ok(typeof value === "string" || (typeof value === "object" && value !== null), "a result");
  }
}

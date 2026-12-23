// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Open App Map, Open Screen… and Open Flow… show web/app's own views in a
// webview panel, one per project and view: web/app's embed build
// (vite.config.embed.ts, src/embed.tsx), copied into dist-embed/. The page
// runs no core: every read, write and core call is a
// message (web/app/src/host/vscode-messages.ts), checked here before
// anything acts on it, and answered from the project's WorkspaceHost
// (unsaved buffers laid over the disk) and its core, which is always given
// the extension's own read, never the page's files (lint alone takes the
// page's text of a flow file the extension read: the flow editor's unsaved
// draft, withFlowDrafts). The page may write
// only exactly a change core worked out for it (an edit or a fix since its
// last readAll), or the exact inverse of a write it made (undo) or that
// write again (redo) (EditLog), through applyCoreResult, which refuses it
// if the editor's text is not the text that change was worked out from. When the project changes the page is
// told to check it again, as the PWA does on focus, and whether a file
// was made or deleted since it read the project; when a write is refused
// it is told to read the project afresh (reread).

import * as vscode from "vscode";

import type { Files, Model, RenderReq, Theme } from "@c65llc/starboard-core";
import { previewWidget } from "@c65llc/starboard-app/src/edits/preview-widget.ts";
import { editChanges, editWithoutNewWidgetErrors } from "@c65llc/starboard-app/src/edits/validate.ts";
import { checkToExtension } from "@c65llc/starboard-app/src/host/vscode-messages.ts";
import type { EmbedConfig, FromExtension, ReadAllResult, Reply, Request, ToExtension } from "@c65llc/starboard-app/src/host/vscode-messages.ts";

import type { Commands } from "./commands.ts";
import type { Project, Projects } from "./projects.ts";
import { OPEN_FLOW_COMMAND, OPEN_GALLERY_COMMAND, OPEN_MAP_COMMAND, OPEN_SCREEN_COMMAND } from "./refs.ts";
import { SvgExportLog } from "./svg-export-log.ts";
import { saveSvgExport } from "./svg-save.ts";
import { applyCoreResult, currentText } from "./write.ts";

export const PANEL_VIEW_TYPE = "starboard.panel";
/** Set by the integration tests' runner only: turns on the panel's test-only messages. */
export const PANEL_TEST_ENV = "STARBOARD_PANEL_TEST";
/** How long after the last change to a project its panels are told to check it again. */
const RELOAD_DELAY_MS = 300;
/** How many of core's edit and fix results a panel keeps, the newest, for a write to match. */
export const MAX_EDITS = 8;
/** How long testApply waits for the page's answer. */
const TEST_APPLY_TIMEOUT_MS = 30_000;

/** The views a panel shows. */
export type PanelView = "screen" | "flow" | "map" | "gallery";

/** The page asked for something the extension will not do. */
export class PanelRefusal extends Error {
  override name = "PanelRefusal";
}

/**
 * How many of the page's own writes a panel keeps the exact inverse of (and
 * the write itself, again), for the screen editor's undo and redo: as many
 * as its history holds steps (web/app/src/screens/history.ts MAX_STEPS).
 */
export const MAX_WRITTEN = 100;

/** A change the page may write: its files, and the files it must find (the read it was worked out from). */
interface Result {
  changes: Record<string, string | null>;
  base: Files;
}

const sameChanges = (a: Readonly<Record<string, string | null>>, b: Readonly<Record<string, string | null>>): boolean => {
  const paths = Object.keys(b);
  return Object.keys(a).length === paths.length && paths.every((p) => Object.hasOwn(a, p) && a[p] === b[p]);
};

/** sameBase reports whether two bases hold the same text (or none) at each of paths. */
const sameBase = (a: Files, b: Files, paths: string[]): boolean =>
  paths.every((p) => Object.hasOwn(a, p) === Object.hasOwn(b, p) && a[p] === b[p]);

/**
 * EditLog is what one panel's page may write. The page is not trusted: it
 * may write only exactly
 *  - an edit or fix result the extension gave it (the newest MAX_EDITS),
 *    onto the extension's read it was worked out from; or
 *  - the exact inverse of a write this panel performed (undo: each path's
 *    text before it, null for a file it made), onto the files as that write
 *    left them; or that write again (redo), onto the files it was made on
 *    (for the newest MAX_WRITTEN writes).
 * Every write is still checked against its base by applyCoreResult, so none
 * lands on text other than the one it was worked out from.
 */
export class EditLog {
  private results: Result[] = [];
  private written: Result[] = [];

  add(changes: Readonly<Record<string, string | null>>, base: Files): void {
    this.results.push({ changes: { ...changes }, base });
    if (this.results.length > MAX_EDITS) this.results.shift();
  }

  clear(): void {
    this.results = [];
    this.written = [];
  }

  /**
   * match is the newest admitted change equal to changes exactly (the same
   * paths, the same text, null as null) whose base ok accepts. Two may
   * write the same texts onto different files: undoing an edit writes back
   * what the edit before it wrote, onto other text.
   */
  private match(
    changes: Readonly<Record<string, string | null>>,
    ok: (base: Files) => boolean,
  ): { pool: Result[]; at: number } | undefined {
    if (Object.keys(changes).length === 0) return undefined;
    for (const pool of [this.written, this.results]) {
      for (let at = pool.length - 1; at >= 0; at--) {
        const r = pool[at];
        if (r && sameChanges(r.changes, changes) && ok(r.base)) return { pool, at };
      }
    }
    return undefined;
  }

  /**
   * find is the files a write of changes must find, when changes equals an
   * admitted change exactly, else undefined; of several, the newest whose
   * files holds accepts (the files as they are now).
   */
  find(changes: Readonly<Record<string, string | null>>, holds: (base: Files) => boolean = () => true): Files | undefined {
    const m = this.match(changes, holds);
    return m ? m.pool[m.at]?.base : undefined;
  }

  /**
   * wrote records that changes, admitted with base, was written: it is
   * taken, and its exact inverse and itself become writable (undo, redo).
   * A write that failed is not recorded, and keeps what it matched.
   */
  wrote(changes: Readonly<Record<string, string | null>>, base: Files): void {
    const paths = Object.keys(changes);
    const m = this.match(changes, (b) => sameBase(b, base, paths));
    if (!m) return;
    const [done] = m.pool.splice(m.at, 1);
    if (!done) return;
    const inverse: Record<string, string | null> = {};
    const after: Files = {};
    for (const p of paths) {
      inverse[p] = Object.hasOwn(done.base, p) ? (done.base[p] as string) : null;
      const text = done.changes[p];
      if (text !== null && text !== undefined) after[p] = text;
    }
    this.admit({ changes: inverse, base: after });
    this.admit(done);
  }

  private admit(r: Result): void {
    const paths = Object.keys(r.changes);
    this.written = this.written.filter((w) => !(sameChanges(w.changes, r.changes) && sameBase(w.base, r.base, paths)));
    this.written.push(r);
    while (this.written.length > 2 * MAX_WRITTEN) this.written.shift();
  }

  /** paths is every path an admitted change changes. */
  paths(): string[] {
    return [...this.results, ...this.written].flatMap((r) => Object.keys(r.changes));
  }
}

/**
 * withFlowDrafts is the files lint reads for a page: the extension's read,
 * with the page's text laid over it for each of flowFiles (the project's
 * flow files) that the read holds, which is the flow editor's unsaved
 * draft. Every other path's text is the read's, and a path the read does
 * not hold is not added: lint never speaks of a file the extension did not
 * read, nor of a screens.yaml the page made up.
 */
export function withFlowDrafts(read: Files, page: Files, flowFiles: Iterable<string>): Files {
  const out: Files = { ...read };
  for (const path of flowFiles) {
    if (Object.hasOwn(read, path) && Object.hasOwn(page, path)) out[path] = page[path] as string;
  }
  return out;
}

/**
 * csp is the panel page's Content-Security-Policy: the bundle's scripts,
 * styles and fonts, and images from it or data: and blob:; and the
 * WebAssembly of the flow description's editor, which it fetches from the
 * bundle. No inline script, no worker, no connection elsewhere.
 */
export function csp(cspSource: string): string {
  return [
    "default-src 'none'",
    `script-src ${cspSource} 'wasm-unsafe-eval'`,
    `connect-src ${cspSource}`,
    `style-src ${cspSource}`,
    `font-src ${cspSource}`,
    `img-src ${cspSource} data: blob:`,
  ].join("; ");
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The page's parts, as webview URIs, and what it shows. */
export interface PageParts {
  cspSource: string;
  script: string;
  style: string;
  title: string;
  config: EmbedConfig;
}

/** pageHtml is the panel's page; the route it opens rides in #app's data-embed as JSON, escaped as an attribute. */
export function pageHtml(p: PageParts): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8" />',
    `<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp(p.cspSource))}" />`,
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<link rel="stylesheet" href="${escapeHtml(p.style)}" />`,
    `<title>${escapeHtml(p.title)}</title>`,
    "</head>",
    "<body>",
    `<div id="app" data-embed="${escapeHtml(JSON.stringify(p.config))}"></div>`,
    `<script type="module" src="${escapeHtml(p.script)}"></script>`,
    "</body>",
    "</html>",
  ].join("\n");
}

/** routeOf is the app's hash route for a view: #/gallery, #/screens/<id>, #/flows/<id>, #/map or #/map/<id>. */
export function routeOf(view: PanelView, id: string): string {
  const e = encodeURIComponent;
  switch (view) {
    case "screen":
      return `#/screens/${e(id)}`;
    case "flow":
      return `#/flows/${e(id)}`;
    case "gallery":
      return "#/gallery";
    case "map":
      return id === "" ? "#/map" : `#/map/${e(id)}`;
  }
}

/** titleOf is a panel's title: Starboard: <screen or flow id>, or Starboard: App map. */
export function titleOf(view: PanelView, id: string): string {
  switch (view) {
    case "map":
      return "Starboard: App map";
    case "gallery":
      return "Starboard: Gallery";
    default:
      return `Starboard: ${id}`;
  }
}

/** What a panel reports under the integration tests. */
export interface PanelReport {
  view: PanelView;
  id: string;
  heading: string;
  tabs: string[];
  nodes: number;
  /** How many thumbnails the gallery shows. */
  thumbs: number;
  /** The notice the page shows, or "" for none. */
  notice: string;
  /** The IDs of the flows the page's model holds. */
  flows: string[];
}

/** stampOf is the stamp of the file at uri: an unsaved buffer's version, else the file's mtime and size, or null. */
async function stampOf(uri: vscode.Uri): Promise<{ mtime: number; size: number } | null> {
  const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
  if (doc?.isDirty) {
    // A buffer has no mtime; its version, negated so it is never a time,
    // moves with every keystroke, so it alone is the stamp.
    return { mtime: -doc.version, size: 0 };
  }
  try {
    const s = await vscode.workspace.fs.stat(uri);
    return { mtime: s.mtime, size: s.size };
  } catch (err) {
    if (err instanceof vscode.FileSystemError && err.code === "FileNotFound") return null;
    throw err;
  }
}

/** One panel: a view of one project, and its page's messages. */
class Panel {
  readonly panel: vscode.WebviewPanel;
  private readonly owner: Panels;
  readonly project: Project;
  readonly view: PanelView;
  readonly id: string;
  private reloadTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly subscriptions: vscode.Disposable[] = [];
  private applied: ((outcome: string) => void)[] = [];
  /** The edit and fix results given to this page, which alone it may write. */
  private readonly edits = new EditLog();
  private readonly svgExports = new SvgExportLog();
  /** Covers invalidation while an authoritative read is still in flight. */
  private svgExportRevision = 0;
  /** The paths the page's last readAll gave it: what it may read and stat, with those its results change. */
  private known = new Set<string>();
  /** The project's files as the page holds them: its last readAll's, with its writes since; null before its first. */
  private held: Set<string> | null = null;

  constructor(owner: Panels, project: Project, view: PanelView, id: string, panel: vscode.WebviewPanel) {
    this.owner = owner;
    this.project = project;
    this.view = view;
    this.id = id;
    this.panel = panel;
    this.subscriptions.push(
      panel.webview.onDidReceiveMessage((msg: unknown) => void this.receive(msg)),
      owner.projects.onDidInvalidate((p) => {
        if (p === project) {
          this.invalidateSvgExports();
          this.reloadSoon();
        }
      }),
    );
  }

  /**
   * post sends msg to the page. A panel closed meanwhile (a reply to a
   * request still in flight, a reload timer) has no page to tell: its
   * webview throws, or its postMessage rejects, and either is dropped.
   */
  private post(msg: FromExtension): void {
    try {
      this.panel.webview.postMessage(msg).then(undefined, () => undefined);
    } catch {
      // Disposed: nobody is listening.
    }
  }

  private reloadSoon(): void {
    clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => void this.tellChanged(), RELOAD_DELAY_MS);
  }

  /**
   * tellChanged tells the page the project changed, and whether its files
   * are other than those the page holds: a file made, deleted or renamed,
   * which the page's check of the files it read cannot see.
   */
  private async tellChanged(): Promise<void> {
    let fileSetChanged = false;
    const held = this.held;
    if (held) {
      try {
        const now = Object.keys((await this.project.host.readAll()).files);
        fileSetChanged = now.length !== held.size || now.some((p) => !held.has(p));
      } catch {
        // The page's own check reads the project and says what failed.
      }
    }
    this.post(fileSetChanged ? { type: "reload", fileSetChanged } : { type: "reload" });
  }

  /** testApply has the page apply ops through the app's state, and resolves with the outcome. */
  testApply(ops: Record<string, unknown>[]): Promise<string> {
    return this.testRun({ type: "test-apply", ops });
  }

  /** testExportSvg clicks the actual File export item in integration-test panels. */
  testExportSvg(): Promise<string> {
    return this.testRun({ type: "test-export-svg" });
  }

  /** testWidget exercises the actual dialog only in integration-test panels. */
  testWidget(action: "open" | "preview" | "create" | "cancel" | "remove-open" | "remove" | "remove-cancel", fields: { id: string; title: string; purpose: string }): Promise<string> {
    return this.testRun({ type: "test-widget", action, fields });
  }

  /** testFix has the page run Fix through the app's state, and resolves with the outcome. */
  testFix(): Promise<string> {
    return this.testRun({ type: "test-fix" });
  }

  /** testLint has the page's flow editor lint flow holding body, unsaved, and resolves with its marks' rules, as JSON. */
  testLint(flow: string, body: string): Promise<string> {
    return this.testRun({ type: "test-lint", flow, body });
  }

  /** testHistory has the page's screen editor make an edit it records for undo (ops), or undo or redo, and resolves with the outcome. */
  testHistory(action: "edit" | "undo" | "redo", ops?: Record<string, unknown>[]): Promise<string> {
    return this.testRun(ops === undefined ? { type: "test-history", action } : { type: "test-history", action, ops });
  }

  /** testRun posts a test-only message and resolves with the outcome the page answers. */
  private testRun(msg: Extract<FromExtension, { type: "test-apply" | "test-fix" | "test-lint" | "test-history" | "test-widget" | "test-export-svg" }>): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.applied = this.applied.filter((r) => r !== settle);
        reject(new Error(`the panel did not answer ${msg.type} in ${TEST_APPLY_TIMEOUT_MS} ms`));
      }, TEST_APPLY_TIMEOUT_MS);
      const settle = (outcome: string) => {
        clearTimeout(timer);
        resolve(outcome);
      };
      this.applied.push(settle);
      this.post(msg);
    });
  }

  /** testRequest answers raw as if the page had sent it, and resolves with the reply: the tests' forged page. */
  testRequest(raw: unknown): Promise<Reply> {
    return new Promise((resolve) => void this.receive(raw, (m) => m.type === "reply" && resolve(m)));
  }

  /** receive acts on a message from the page; reply is where its answers go (the page, or testRequest's forged one). */
  private async receive(raw: unknown, reply: (msg: FromExtension) => void = (m) => this.post(m)): Promise<void> {
    const checked = checkToExtension(raw);
    if (!checked.ok) {
      this.owner.log(`Starboard's panel ${titleOf(this.view, this.id)} refused a message: ${checked.error}`);
      // A request that carried an id is answered, so the page does not wait on it.
      const id = (raw as { id?: unknown } | null)?.id;
      if (typeof id === "number" && Number.isSafeInteger(id) && id >= 0) {
        reply({ type: "reply", id, ok: false, error: `Refused: ${checked.error}.`, name: "PanelRefusal" });
      }
      return;
    }
    const msg: ToExtension = checked.value;
    switch (msg.type) {
      case "rendered":
        if (this.owner.testing) this.owner.report({ view: this.view, id: this.id, heading: msg.heading, tabs: msg.tabs, nodes: msg.nodes, thumbs: msg.thumbs, notice: msg.notice, flows: msg.flows });
        return;
      case "applied":
        if (this.owner.testing) this.applied.shift()?.(msg.outcome);
        return;
      default:
        await this.answer(msg, reply);
    }
  }

  private async answer(req: Request, reply: (msg: FromExtension) => void): Promise<void> {
    try {
      reply({ type: "reply", id: req.id, ok: true, value: await this.run(req) });
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      const error = e.message || String(err);
      if (req.type === "write") this.owner.log(`Starboard's panel ${titleOf(this.view, this.id)} wrote nothing: ${error}`);
      reply({ type: "reply", id: req.id, ok: false, error, name: e.name });
      // The page keeps a failed change to save again with its next, and a
      // refusal changes nothing a reload would notice: that union would
      // match no result and be refused in turn. Have it read afresh.
      if (req.type === "write") reply({ type: "reread", reason: error });
    }
  }

  private invalidateSvgExports(): void {
    this.svgExportRevision++;
    this.svgExports.clear();
  }

  private uri(path: string): vscode.Uri {
    return vscode.Uri.joinPath(this.project.root, ...path.split("/"));
  }

  /** readable throws PanelRefusal unless path is a file the page was given, or one a result of its changes. */
  private readable(path: string): void {
    if (!this.known.has(path) && !this.edits.paths().includes(path)) {
      throw new PanelRefusal(`${path} is not a file of the project the panel read.`);
    }
  }

  private async run(req: Request): Promise<unknown> {
    switch (req.type) {
      case "readAll": {
        // A fresh read: the changes worked out from the old one are stale.
        this.edits.clear();
        this.invalidateSvgExports();
        const read = await this.project.host.readAll();
        this.known = new Set(Object.keys(read.files));
        this.held = new Set(this.known);
        const out: ReadAllResult = { files: read.files, content: read.content, listedOnly: [...read.listedOnly] };
        return out;
      }
      case "read":
        this.readable(req.path);
        return (await currentText(this.uri(req.path))) ?? null;
      case "stat":
        this.readable(req.path);
        return stampOf(this.uri(req.path));
      case "write": {
        if (this.edits.find(req.changes) === undefined) {
          throw new PanelRefusal("the write is not a change core worked out for this panel, so nothing was written.");
        }
        // Of the admitted changes alike, the one worked out from the text there now.
        const paths = Object.keys(req.changes);
        const now = new Map<string, string | undefined>();
        for (const path of paths) now.set(path, await currentText(this.uri(path)));
        const holds = (b: Files) => paths.every((p) => (Object.hasOwn(b, p) ? b[p] : undefined) === now.get(p));
        const base = this.edits.find(req.changes, holds) ?? (this.edits.find(req.changes) as Files);
        this.invalidateSvgExports();
        await applyCoreResult(this.project, req.changes, base);
        this.edits.wrote(req.changes, base);
        for (const [path, text] of Object.entries(req.changes)) {
          this.known.add(path);
          if (text === null) this.held?.delete(path);
          else this.held?.add(path);
        }
        return null;
      }
      case "exportSvg": {
        const read = await this.project.host.readAll();
        const grant = this.svgExports.claim(req.svg, read.files);
        if (!grant) {
          throw new PanelRefusal("The SVG export is not a current renderer result for this panel. Select the current document and retry Export Wireframe SVG.");
        }
        return saveSvgExport({
          root: this.project.root,
          readSources: async () => (await this.project.host.readAll()).files,
        }, req.filename, req.svg, grant, options => this.owner.chooseSvgDestination(options));
      }
      case "core":
        return this.core(req);
    }
  }

  /**
   * core answers a core call on the extension's own read of the project:
   * the page's files are not trusted, so they are replaced, and of its
   * arguments only the rest (edit's ops, lint's strict, render's screen,
   * renderMany's requests) are kept, as checkToExtension checked them. Lint
   * alone also takes the page's text of the flow files that read holds
   * (withFlowDrafts), so the flow editor's findings follow its unsaved draft; lint writes nothing
   * and answers only this page. An edit's or a fix's result is kept, with
   * that read, as a change the page may write; a dryEdit's never is.
   */
  private async core(req: Request & { type: "core" }): Promise<unknown> {
    const revision = this.svgExportRevision;
    const read = (await this.project.host.readAll()).files;
    const args = [read, ...req.args.slice(1)];
    const core = this.project.core;
    switch (req.fn) {
      case "edit": {
        const result = await editWithoutNewWidgetErrors(core, read, args[1] as Parameters<typeof core.edit>[1]);
        this.edits.add(editChanges(result), read);
        return result;
      }
      case "linkWidget": {
        const result = await core.linkWidget(read, args[1] as string);
        this.edits.add(result.files, read);
        return result;
      }
      case "dryEdit":
        // Only asked whether core allows it: never kept, so never written.
        return editWithoutNewWidgetErrors(core, read, args[1] as Parameters<typeof core.edit>[1]);
      case "previewWidget":
        // Candidate rendering uses this host's read and never grants a write.
        return previewWidget(core, read, args[1] as Parameters<typeof core.edit>[1], args[2] as string, args[3] as Theme | undefined);
      case "fix": {
        const result = await core.fix(read);
        const changes: Record<string, string | null> = { ...result.write };
        for (const path of result.remove) changes[path] = null;
        if (Object.keys(changes).length > 0) this.edits.add(changes, read);
        return result;
      }
      case "model":
        return core.model(read);
      case "lint": {
        const files = withFlowDrafts(read, req.args[0] as Files, await this.flowFiles());
        return args.length > 1 ? core.lint(files, args[1] as boolean) : core.lint(files);
      }
      case "render": {
        const receipt = revision === this.svgExportRevision ? this.svgExports.begin(read) : undefined;
        const svg = await core.render(read, args[1] as string, args[2] as string, (args[3] as string | undefined) || undefined,
          (args[4] as Theme | null | undefined) ?? undefined, (args[5] as string | undefined) || undefined);
        receipt?.record(svg);
        return svg;
      }
      case "renderMany":
        return core.renderMany(read, args[1] as RenderReq[], args[2] as Theme | undefined);
      case "renderLayout":
        return core.renderLayout(read, args[1] as string, args[2] as string, (args[3] as Theme | null | undefined) ?? undefined,
          (args[4] as string | undefined) || undefined);
      case "scene":
        return core.scene(read, args[1] as string, args[2] as string, args[3] as Theme | undefined);
      case "widgetScene":
        return core.widgetScene(read, args[1] as string, args[2] as Theme | undefined);
      case "renderWidget": {
        const receipt = revision === this.svgExportRevision ? this.svgExports.begin(read) : undefined;
        const svg = await core.renderWidget(read, args[1] as string, args[2] as Theme | undefined);
        receipt?.record(svg);
        return svg;
      }
      case "renderWidgetLayout":
        return core.renderWidgetLayout(read, args[1] as string, args[2] as Theme | undefined);
      case "playMotion":
        return core.playMotion(read, args[1] as Theme | undefined);
      case "walkthrough":
        return core.walkthrough(read, args[1] as string, args[2] as string, args[3] as Theme | undefined);
      case "scope":
        return core.scope(read);
    }
  }

  /** flowFiles is the paths of the project's flow files, as its model has them; none when it cannot be read. */
  private async flowFiles(): Promise<string[]> {
    try {
      return (await this.project.model()).flows.map((f) => f.file);
    } catch {
      return [];
    }
  }

  dispose(): void {
    this.invalidateSvgExports();
    clearTimeout(this.reloadTimer);
    for (const d of this.subscriptions) d.dispose();
    for (const resolve of this.applied) resolve("disposed");
    this.applied = [];
  }
}

/** The panels, and the commands that open them. */
export class Panels implements vscode.Disposable {
  readonly projects: Projects;
  private readonly commands: Commands;
  private readonly embed: vscode.Uri;
  readonly log: (message: string) => void;
  /** Whether the page's test-only messages are on: under the integration tests alone. */
  readonly testing: boolean;
  private readonly open = new Map<string, Panel>();
  private readonly reported = new vscode.EventEmitter<PanelReport>();
  /** Fires, under the integration tests, each time a panel's page reports what it shows. */
  readonly onDidReport = this.reported.event;
  private readonly registration: vscode.Disposable;

  constructor(
    projects: Projects,
    commands: Commands,
    extensionUri: vscode.Uri,
    log: (message: string) => void,
    testing = process.env[PANEL_TEST_ENV] === "1",
  ) {
    this.projects = projects;
    this.commands = commands;
    this.embed = vscode.Uri.joinPath(extensionUri, "dist-embed");
    this.log = log;
    this.testing = testing;
    this.registration = vscode.Disposable.from(
      this.reported,
      vscode.commands.registerCommand(OPEN_GALLERY_COMMAND, (at: unknown) => this.openGallery(at)),
      vscode.commands.registerCommand(OPEN_MAP_COMMAND, (id: unknown, at: unknown) => this.openMap(id, at)),
      vscode.commands.registerCommand(OPEN_SCREEN_COMMAND, (id: unknown, at: unknown) => this.openScreen(id, at)),
      vscode.commands.registerCommand(OPEN_FLOW_COMMAND, (id: unknown, at: unknown) => this.openFlow(id, at)),
      projects.onDidChange(() => {
        // A project that is gone takes its panels with it.
        const live = new Set(projects.all());
        for (const p of [...this.open.values()]) if (!live.has(p.project)) p.panel.dispose();
      }),
    );
  }

  /**
   * chooseSvgDestination uses the trusted editor UI port, never a webview URI.
   * @param options Suggested name and SVG filter for the editor dialog.
   * @returns The user's destination, or undefined after cancellation.
   * @throws The UI port's original failure; the save boundary wraps its cause.
   */
  chooseSvgDestination(options: vscode.SaveDialogOptions): Thenable<vscode.Uri | undefined> {
    const ui = this.commands.ui;
    return ui.saveSvg ? ui.saveSvg(options) : vscode.window.showSaveDialog(options);
  }

  report(r: PanelReport): void {
    this.reported.fire(r);
  }

  /**
   * projectAndModel is the project a command acts on, and its model: the
   * project of at (a file URI string, as the hover and CodeLens pass), or
   * else the active editor's, the only one, or the one picked.
   */
  private async projectAndModel(at: unknown): Promise<{ project: Project; model: Model } | undefined> {
    let project: Project | undefined;
    if (typeof at === "string") {
      try {
        project = this.projects.projectFor(vscode.Uri.parse(at, true));
      } catch {
        project = undefined;
      }
      if (!project) return undefined;
    } else {
      project = await this.commands.projectOf();
    }
    if (!project) return undefined;
    const model = await project.model().catch((err: unknown) => {
      this.commands.ui.error(`Starboard could not read the project: ${err instanceof Error ? err.message : String(err)}`);
      return undefined;
    });
    return model ? { project, model } : undefined;
  }

  /** openGallery opens the project's gallery of screens. */
  async openGallery(at?: unknown): Promise<void> {
    const got = await this.projectAndModel(at);
    if (got) await this.show(got.project, "gallery", "");
  }

  /** openMap opens the project's app map, centred on screen id when one is given. */
  async openMap(id?: unknown, at?: unknown): Promise<void> {
    const got = await this.projectAndModel(at);
    if (!got) return;
    if (typeof id === "string" && id !== "" && !got.model.screens.some((s) => s.id === id)) {
      this.log(`Starboard's app map was asked to centre on ${id}, which the project does not have.`);
      return;
    }
    await this.show(got.project, "map", typeof id === "string" ? id : "");
  }

  /** openScreen opens screen id, or the one picked from the project's screens. */
  async openScreen(id?: unknown, at?: unknown): Promise<void> {
    const got = await this.projectAndModel(at);
    if (!got) return;
    const ids = got.model.screens.map((s) => ({ label: s.id, description: s.title, value: s.id }));
    const chosen = await this.choose(id, ids, "Starboard: Open screen", "Which screen?");
    if (chosen !== undefined) await this.show(got.project, "screen", chosen);
  }

  /** openFlow opens flow id, or the one picked from the project's flows. */
  async openFlow(id?: unknown, at?: unknown): Promise<void> {
    const got = await this.projectAndModel(at);
    if (!got) return;
    const ids = got.model.flows.map((f) => ({ label: f.id, description: f.title, value: f.id }));
    const chosen = await this.choose(id, ids, "Starboard: Open flow", "Which flow?");
    if (chosen !== undefined) await this.show(got.project, "flow", chosen);
  }

  /** choose is id when it is one of items, nothing when it is another, or the item picked when there is no id. */
  private async choose(id: unknown, items: { label: string; description: string; value: string }[], title: string, placeHolder: string): Promise<string | undefined> {
    if (id !== undefined && id !== null) {
      if (typeof id === "string" && items.some((i) => i.value === id)) return id;
      this.log(`Starboard's panel was asked to open ${String(id)}, which the project does not have.`);
      return undefined;
    }
    if (items.length === 0) {
      this.commands.ui.info("The project has none to open yet.");
      return undefined;
    }
    return (await this.commands.ui.pickOne(items, { title, placeHolder }))?.value;
  }

  /** find is the open panel of a view, if any. */
  find(view: PanelView, id: string, project?: Project): vscode.WebviewPanel | undefined {
    for (const p of this.open.values()) {
      if (p.view === view && p.id === id && (!project || p.project === project)) return p.panel;
    }
    return undefined;
  }

  private entry(view: PanelView, id: string): Panel | undefined {
    return [...this.open.values()].find((x) => x.view === view && x.id === id);
  }

  /** testApply has the open panel of a view apply ops, under the integration tests alone. */
  testApply(view: PanelView, id: string, ops: Record<string, unknown>[]): Promise<string> {
    const p = this.entry(view, id);
    if (!this.testing || !p) return Promise.reject(new Error(`no panel of ${view} ${id} to apply to`));
    return p.testApply(ops);
  }

  /** testExportSvg drives the actual File menu under integration tests alone. */
  testExportSvg(view: PanelView, id: string): Promise<string> {
    const p = this.entry(view, id);
    if (!this.testing || !p) return Promise.reject(new Error(`no test panel of ${view} ${id}`));
    return p.testExportSvg();
  }

  /** testWidget exercises real dialog controls under integration tests alone. */
  testWidget(view: PanelView, id: string, action: "open" | "preview" | "create" | "cancel" | "remove-open" | "remove" | "remove-cancel", fields: { id: string; title: string; purpose: string }): Promise<string> {
    const p = this.entry(view, id);
    if (!this.testing || !p) return Promise.reject(new Error(`no test panel of ${view} ${id}`));
    return p.testWidget(action, fields);
  }

  /** testFix has the open panel of a view run Fix, under the integration tests alone. */
  testFix(view: PanelView, id: string): Promise<string> {
    const p = this.entry(view, id);
    if (!this.testing || !p) return Promise.reject(new Error(`no panel of ${view} ${id} to fix`));
    return p.testFix();
  }

  /** testLint has the open panel of a view lint flow's editor holding body, under the integration tests alone. */
  testLint(view: PanelView, id: string, flow: string, body: string): Promise<string> {
    const p = this.entry(view, id);
    if (!this.testing || !p) return Promise.reject(new Error(`no panel of ${view} ${id} to lint`));
    return p.testLint(flow, body);
  }

  /** testHistory has the open panel of a view edit through its history, undo or redo, under the integration tests alone. */
  testHistory(view: PanelView, id: string, action: "edit" | "undo" | "redo", ops?: Record<string, unknown>[]): Promise<string> {
    const p = this.entry(view, id);
    if (!this.testing || !p) return Promise.reject(new Error(`no panel of ${view} ${id} to ${action} in`));
    return p.testHistory(action, ops);
  }

  /** testRequest has the open panel of a view answer raw as if its page sent it, under the integration tests alone. */
  testRequest(view: PanelView, id: string, raw: unknown): Promise<Reply> {
    const p = this.entry(view, id);
    if (!this.testing || !p) return Promise.reject(new Error(`no panel of ${view} ${id} to ask`));
    return p.testRequest(raw);
  }

  /** show reveals the panel of view id in project, opening one if there is none. */
  async show(project: Project, view: PanelView, id: string): Promise<void> {
    const key = `${project.root.toString()}|${view}|${id}`;
    const have = this.open.get(key);
    if (have) {
      have.panel.reveal();
      return;
    }
    const title = titleOf(view, id);
    const panel = vscode.window.createWebviewPanel(PANEL_VIEW_TYPE, title, vscode.ViewColumn.Active, {
      enableScripts: true,
      // The page loads its own bundle alone: every file of the project comes as a message.
      localResourceRoots: [this.embed],
    });
    const entry = new Panel(this, project, view, id, panel);
    this.open.set(key, entry);
    panel.onDidDispose(() => {
      entry.dispose();
      if (this.open.get(key) === entry) this.open.delete(key);
    });
    const name = project.root.path.split("/").filter((s) => s !== "").pop() ?? "";
    panel.webview.html = pageHtml({
      cspSource: panel.webview.cspSource,
      script: panel.webview.asWebviewUri(vscode.Uri.joinPath(this.embed, "embed.js")).toString(),
      style: panel.webview.asWebviewUri(vscode.Uri.joinPath(this.embed, "embed.css")).toString(),
      title,
      config: { route: routeOf(view, id), name, ...(this.testing ? { test: true } : {}) },
    });
  }

  dispose(): void {
    for (const p of [...this.open.values()]) p.panel.dispose();
    this.open.clear();
    this.registration.dispose();
  }
}

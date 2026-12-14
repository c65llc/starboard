// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The panel, on fixtures.panel: Open Screen shows auth.sign-in in a
// webview running web/app's own Screens view, with no Source tab; an edit
// made through the page's state lands in the screens.yaml buffer through
// applyCoreResult; typing in screens.yaml, unsaved, has the page read it
// again; a page that forges a write, or writes a change worked out from
// text the editor has changed since, writes nothing; and after a refused
// write the page reads the project afresh, so its next edit saves. A flow
// file made while a panel is open shows in its page; the flow editor's
// lint reads its unsaved text, and only a flow file's. The screen
// editor's undo and redo write back the page's own writes exactly, and a
// dry run's result is never writable.
// What the page rendered, and the outcome of an edit it was asked to
// make, come back in the test-only messages STARBOARD_PANEL_TEST turns on
// (runTest.ts); a forged page is testRequest, which hands the panel a
// message as if its page had sent it.

import * as assert from "node:assert/strict";
import { existsSync, linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import * as vscode from "vscode";
import type { EditOp } from "@c65llc/starboard-core";

import { splitFlow } from "@c65llc/starboard-app/src/flows/body.ts";

import { SCREENS } from "../../fixtures/fixtures.ts";
import type { StarboardApi } from "../../../src/extension.ts";
import type { PanelReport } from "../../../src/panel.ts";
import { applyCoreResult } from "../../../src/write.ts";
import { api, fileIn, waitFor } from "./helpers.ts";

const root = process.env["STARBOARD_WORKSPACE"] ?? "";
const screens = fileIn(root, SCREENS);
const SCREEN = "auth.sign-in";
const FLOW = "add-activity";
const FLOW_FILE = `docs/flows/flows/${FLOW}.md`;

/** purposeOp sets auth.sign-in's purpose, as the Inspector's Purpose field does. */
function purposeOp(value: string): Record<string, unknown> {
  return { op: "set", screen: SCREEN, path: "", key: "purpose", value };
}

describe("panel", () => {
  let starboard: StarboardApi;
  const reports: PanelReport[] = [];
  let listening: vscode.Disposable | undefined;

  before(async () => {
    starboard = await api();
    listening = starboard.panels.onDidReport((r) => reports.push(r));
  });

  after(() => listening?.dispose());

  /**
   * seen waits for a report that ok holds of, among those from the from-th
   * on, and is it; on a timeout it says what the pages did report.
   */
  async function seen(what: string, ok: (r: PanelReport) => boolean, from = 0): Promise<PanelReport> {
    await waitFor(what, () => reports.slice(from).some(ok), 40_000).catch((err: unknown) => {
      throw new Error(`${err instanceof Error ? err.message : String(err)}; the panels reported ${JSON.stringify(reports.slice(from))}`);
    });
    const found = reports.slice(from).find(ok);
    assert.ok(found);
    return found;
  }

  it("Open Screen shows the screen in a panel: its title rendered, and no Source tab", async () => {
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    const panel = starboard.panels.find("screen", SCREEN);
    assert.ok(panel, "no panel for the screen");
    assert.equal(panel.title, `Starboard: ${SCREEN}`);
    const report = await seen("the screen's title", (r) => r.view === "screen" && r.id === SCREEN && r.heading === "Sign in" && r.tabs.length > 0);
    assert.ok(report.tabs.includes("phone"), JSON.stringify(report));
    assert.ok(!report.tabs.includes("Source"), `the panel shows a Source tab: ${JSON.stringify(report)}`);
    // Opening it again reveals the same panel.
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    assert.equal(starboard.panels.find("screen", SCREEN), panel);
  });

  it("Open Gallery opens a panel at #/gallery, its thumbnails drawn by the extension's core", async () => {
    await vscode.commands.executeCommand("starboard.openGallery");
    const gallery = starboard.panels.find("gallery", "");
    assert.ok(gallery, "no panel for the gallery");
    assert.equal(gallery.title, "Starboard: Gallery");
    await seen("the gallery's thumbnails", (r) => r.view === "gallery" && r.heading === "Gallery" && r.thumbs > 0);
  });

  it("Open App Map and Open Flow open panels of their own", async () => {
    await vscode.commands.executeCommand("starboard.openMap");
    const map = starboard.panels.find("map", "");
    assert.ok(map, "no panel for the app map");
    assert.equal(map.title, "Starboard: App map");
    // The map's layout runs in the page, with no worker.
    await seen("the app map's screens", (r) => r.view === "map" && r.heading === "App map" && r.nodes > 0);

    await vscode.commands.executeCommand("starboard.openFlow", "add-activity");
    const flow = starboard.panels.find("flow", "add-activity");
    assert.ok(flow, "no panel for the flow");
    assert.equal(flow.title, "Starboard: add-activity");
    await seen("the flow's title", (r) => r.view === "flow" && r.heading === "Add an activity");
  });

  describe("SVG export authorization", () => {
    let next = 8_000_000;
    const ask = (raw: Record<string, unknown>) => starboard.panels.testRequest("screen", SCREEN, { ...raw, id: next++ });

    beforeEach(async () => {
      starboard.panels.find("screen", SCREEN)?.dispose();
      const from = reports.length;
      await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
      await seen("the current screen before export", r => r.view === "screen" && r.id === SCREEN && r.heading === "Sign in", from);
      await ask({ type: "readAll" });
    });

    async function rendered(): Promise<string> {
      const result = await ask({ type: "core", fn: "render", args: [{}, SCREEN, "phone"] });
      assert.ok(result.ok);
      assert.equal(typeof result.value, "string");
      return result.value as string;
    }

    it("refuses arbitrary SVG that the extension never rendered", async () => {
      const result = await ask({ type: "exportSvg", filename: "forged.svg", svg: "<svg>forged panel bytes</svg>" });
      assert.equal(result.ok, false, "an untrusted panel's arbitrary text must never become a save");
    });

    it("exports through the actual webview File menu and reports the saved SVG", async () => {
      const folder = mkdtempSync(join(tmpdir(), "starboard-panel-menu-svg-"));
      const destination = vscode.Uri.file(join(folder, "menu.svg"));
      const previous = starboard.commands.ui;
      const sources = readFileSync(screens.fsPath);
      let choices = 0;
      starboard.commands.ui = { ...previous, saveSvg: async () => { choices++; return destination; } };
      try {
        const expected = await rendered();
        const outcome = await starboard.panels.testExportSvg("screen", SCREEN);
        assert.match(outcome, /^Saved .*\.svg\.$/);
        assert.equal(choices, 1);
        assert.deepEqual(readFileSync(destination.fsPath), Buffer.from(expected, "utf8"));
        assert.deepEqual(readFileSync(screens.fsPath), sources);
      } finally {
        starboard.commands.ui = previous;
        rmSync(folder, { recursive: true, force: true });
      }
    });

    it("saves only exact authoritative renderer bytes to the dialog's selected file", async () => {
      const folder = mkdtempSync(join(tmpdir(), "starboard-panel-svg-"));
      const destination = vscode.Uri.file(join(folder, "chosen.svg"));
      const previous = starboard.commands.ui;
      const sources = readFileSync(screens.fsPath);
      let choices = 0;
      const scripted = { ...previous, saveSvg: async () => { choices++; return destination; } };
      starboard.commands.ui = scripted;
      try {
        const svg = await rendered();
        const result = await ask({ type: "exportSvg", filename: "hint.svg", svg });
        assert.deepEqual(result, { type: "reply", id: next - 1, ok: true, value: true });
        assert.equal(choices, 1);
        assert.deepEqual(readFileSync(destination.fsPath), Buffer.from(svg, "utf8"));
        assert.deepEqual(readFileSync(screens.fsPath), sources);
      } finally {
        starboard.commands.ui = previous;
        rmSync(folder, { recursive: true, force: true });
      }
    });

    it("exports a complete widget through the authoritative widget renderer", async () => {
      const project = starboard.projects.projectFor(screens);
      assert.ok(project);
      const doc = await vscode.workspace.openTextDocument(screens);
      const original = doc.getText();
      const wasDirty = doc.isDirty;
      const previous = starboard.commands.ui;
      const folder = mkdtempSync(join(tmpdir(), "starboard-widget-svg-"));
      const destination = vscode.Uri.file(join(folder, "widget.svg"));
      const widget = "svg-export-native";
      starboard.commands.ui = { ...previous, ...{ saveSvg: async () => destination } };
      try {
        const read = await project.host.readAll();
        const edit = await project.core.edit(read.files, [{ op: "addWidget", widget, value: {
          id: widget, title: "Exported widget", purpose: "SVG fixture",
          layout: [{ region: "content", kind: "row", children: [{ region: "text", kind: "text", label: "Complete widget content" }] }],
        } }]);
        const from = reports.length;
        await applyCoreResult(project, edit.files, read.files);
        await seen("the panel's refreshed widget sources", r => r.view === "screen" && r.id === SCREEN && r.notice.includes("Reloaded"), from);
        await ask({ type: "readAll" });
        const rendered = await ask({ type: "core", fn: "renderWidget", args: [{}, widget] });
        assert.ok(rendered.ok);
        assert.equal(typeof rendered.value, "string");
        const beforeExport = doc.getText();
        const result = await ask({ type: "exportSvg", filename: "widget.svg", svg: rendered.value });
        assert.ok(result.ok);
        assert.equal(result.value, true);
        assert.deepEqual(readFileSync(destination.fsPath), Buffer.from(rendered.value as string, "utf8"));
        assert.equal(doc.getText(), beforeExport);
      } finally {
        starboard.commands.ui = previous;
        const restore = new vscode.WorkspaceEdit();
        restore.replace(screens, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), original);
        assert.ok(await vscode.workspace.applyEdit(restore));
        if (!wasDirty) assert.ok(await doc.save());
        rmSync(folder, { recursive: true, force: true });
      }
    });

    it("preserves a real dirty destination buffer and its original disk bytes", async () => {
      const folder = mkdtempSync(join(tmpdir(), "starboard-dirty-svg-"));
      const destination = vscode.Uri.file(join(folder, "dirty.svg"));
      const original = '<svg xmlns="http://www.w3.org/2000/svg">original</svg>\n';
      writeFileSync(destination.fsPath, original);
      const doc = await vscode.workspace.openTextDocument(destination);
      const previous = starboard.commands.ui;
      starboard.commands.ui = { ...previous, ...{ saveSvg: async () => destination } };
      try {
        const edit = new vscode.WorkspaceEdit();
        edit.insert(destination, doc.positionAt(doc.getText().length), "unsaved destination changes");
        assert.ok(await vscode.workspace.applyEdit(edit));
        assert.equal(doc.isDirty, true);
        const dirty = doc.getText();
        const svg = await rendered();
        const result = await ask({ type: "exportSvg", filename: "hint.svg", svg });
        assert.equal(result.ok, false);
        if (!result.ok) assert.match(result.error, /unsaved editor changes/);
        assert.equal(doc.getText(), dirty);
        assert.equal(doc.isDirty, true);
        assert.equal(readFileSync(destination.fsPath, "utf8"), original);
      } finally {
        starboard.commands.ui = previous;
        const restore = new vscode.WorkspaceEdit();
        restore.replace(destination, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), original);
        assert.ok(await vscode.workspace.applyEdit(restore));
        assert.ok(await doc.save());
        rmSync(folder, { recursive: true, force: true });
      }
    });

    it("preserves a dirty buffer when the chosen file differs only in path casing", async () => {
      const folder = mkdtempSync(join(tmpdir(), "starboard-case-dirty-svg-"));
      const opened = vscode.Uri.file(join(folder, "Unsaved.svg"));
      const destination = vscode.Uri.file(join(folder, "unsaved.svg"));
      const original = '<svg xmlns="http://www.w3.org/2000/svg">original</svg>\n';
      writeFileSync(opened.fsPath, original);
      // Both spellings identify one file on case-insensitive systems; a hard
      // link provides the same case-equivalent alias on case-sensitive runners.
      if (!existsSync(destination.fsPath)) linkSync(opened.fsPath, destination.fsPath);
      const doc = await vscode.workspace.openTextDocument(opened);
      const previous = starboard.commands.ui;
      starboard.commands.ui = { ...previous, saveSvg: async () => destination };
      try {
        const edit = new vscode.WorkspaceEdit();
        edit.insert(opened, doc.positionAt(doc.getText().length), "unsaved destination changes");
        assert.ok(await vscode.workspace.applyEdit(edit));
        assert.equal(doc.isDirty, true);
        const dirty = doc.getText();
        const result = await ask({ type: "exportSvg", filename: "hint.svg", svg: await rendered() });
        assert.equal(result.ok, false, `case-equivalent save wrote original disk bytes: ${readFileSync(opened.fsPath, "utf8") !== original}`);
        if (!result.ok) assert.match(result.error, /unsaved editor changes/);
        assert.equal(doc.getText(), dirty);
        assert.equal(doc.isDirty, true);
        assert.equal(readFileSync(opened.fsPath, "utf8"), original);
        assert.equal(readFileSync(destination.fsPath, "utf8"), original);
      } finally {
        starboard.commands.ui = previous;
        // Revert this disposable editor without saving over a disk conflict;
        // cleanup must not replace the assertion that exposed the original write.
        await vscode.window.showTextDocument(doc);
        await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor");
        rmSync(folder, { recursive: true, force: true });
      }
    });

    it("rereading invalidates a rendered SVG before any dialog opens", async () => {
      const previous = starboard.commands.ui;
      let choices = 0;
      starboard.commands.ui = { ...previous, ...{ saveSvg: async () => { choices++; return undefined; } } };
      try {
        const svg = await rendered();
        await ask({ type: "readAll" });
        const result = await ask({ type: "exportSvg", filename: "stale.svg", svg });
        assert.equal(result.ok, false);
        assert.equal(choices, 0);
      } finally {
        starboard.commands.ui = previous;
      }
    });

    it("an invalidation during the authoritative read cannot authorize its late result", async () => {
      const project = starboard.projects.projectFor(screens);
      assert.ok(project);
      const other = (await project.model()).screens.find(screen => screen.id !== SCREEN);
      assert.ok(other);
      const previous = starboard.commands.ui;
      const originalRead = project.host.readAll;
      let choices = 0;
      let invalidated = false;
      starboard.commands.ui = { ...previous, ...{ saveSvg: async () => { choices++; return undefined; } } };
      project.host.readAll = async () => {
        const result = await originalRead.call(project.host);
        if (!invalidated) { invalidated = true; starboard.projects.invalidate(project); }
        return result;
      };
      try {
        const rendered = await ask({ type: "core", fn: "render", args: [{}, other.id, "phone"] });
        assert.ok(rendered.ok);
        assert.equal(typeof rendered.value, "string");
        project.host.readAll = originalRead;
        const result = await ask({ type: "exportSvg", filename: "late.svg", svg: rendered.value });
        assert.equal(result.ok, false);
        assert.equal(choices, 0);
      } finally {
        project.host.readAll = originalRead;
        starboard.commands.ui = previous;
      }
    });

    it("a project invalidation during the dialog prevents writing even with identical files", async () => {
      const folder = mkdtempSync(join(tmpdir(), "starboard-panel-stale-svg-"));
      const destination = vscode.Uri.file(join(folder, "stale.svg"));
      const previous = starboard.commands.ui;
      let choices = 0;
      const scripted = { ...previous, saveSvg: async () => {
        choices++;
        const project = starboard.projects.projectFor(screens);
        assert.ok(project);
        starboard.projects.invalidate(project);
        return destination;
      } };
      starboard.commands.ui = scripted;
      try {
        const svg = await rendered();
        const result = await ask({ type: "exportSvg", filename: "hint.svg", svg });
        assert.equal(result.ok, false);
        assert.equal(choices, 1);
        assert.equal(existsSync(destination.fsPath), false);
      } finally {
        starboard.commands.ui = previous;
        rmSync(folder, { recursive: true, force: true });
      }
    });
  });

  it("an edit made through the page's state lands in the screens.yaml buffer, and on disk", async () => {
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    // Beside the panel, so the panel stays visible (a hidden webview's page is gone).
    const doc = await vscode.workspace.openTextDocument(screens);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
    const purpose = "Set from the panel";
    const outcome = await starboard.panels.testApply("screen", SCREEN, [purposeOp(purpose)]);
    assert.equal(outcome, "saved");
    assert.ok(doc.getText().includes(`purpose: ${purpose}`), "the buffer has no new purpose");
    assert.equal(doc.isDirty, false);
    assert.ok(readFileSync(screens.fsPath, "utf8").includes(`purpose: ${purpose}`), "the file has no new purpose");
  });

  it("undoes and redoes an edit made through the page's history, and still refuses any other text", async () => {
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    const doc = await vscode.workspace.openTextDocument(screens);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
    const was = readFileSync(screens.fsPath, "utf8");
    const purpose = "Made to be undone";
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "edit", [purposeOp(purpose)]), "saved");
    assert.ok(readFileSync(screens.fsPath, "utf8").includes(`purpose: ${purpose}`), "the edit did not land");

    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "undo"), "saved");
    assert.equal(readFileSync(screens.fsPath, "utf8"), was);
    assert.equal(doc.getText(), was);
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "redo"), "saved");
    assert.ok(readFileSync(screens.fsPath, "utf8").includes(`purpose: ${purpose}`), "the redo did not land");

    // Any text but an exact inverse or a re-apply of the page's own writes is still refused.
    let next = 3_000_000;
    const ask = (raw: Record<string, unknown>) => starboard.panels.testRequest("screen", SCREEN, { ...raw, id: next++ });
    const now = readFileSync(screens.fsPath, "utf8");
    for (const forged of [`${was}# Forged by the page.\n`, was.replace("title: Sign in", "title: Forged")]) {
      const reply = await ask({ type: "write", changes: { [SCREENS]: forged } });
      assert.equal(reply.ok, false, JSON.stringify(reply));
      assert.match(reply.ok ? "" : reply.error, /not a change core worked out/);
      assert.equal(readFileSync(screens.fsPath, "utf8"), now);
    }

    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "undo"), "saved");
    assert.equal(readFileSync(screens.fsPath, "utf8"), was);
    assert.equal(doc.isDirty, false);
  });

  it("creates through the actual native widget dialog, with read-only preview, cancellation and history", async () => {
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    const doc = await vscode.workspace.openTextDocument(screens);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
    const before = readFileSync(screens.fsPath, "utf8");
    const fields = { id: "native-note", title: "Native note · 漢字", purpose: "Reusable native note" };
    const step = async (action: "open" | "preview" | "create" | "cancel") => JSON.parse(await starboard.panels.testWidget("screen", SCREEN, action, fields)) as { open: boolean; preview: string; problem: string; route: string };
    assert.equal((await step("open")).open, true);
    const preview = await step("preview");
    assert.equal(preview.open, true);
    assert.equal(preview.problem, "");
    assert.match(decodeURIComponent(preview.preview), /Native note · 漢字/);
    assert.equal(readFileSync(screens.fsPath, "utf8"), before);
    assert.equal(doc.getText(), before);
    assert.equal((await step("cancel")).open, false);
    assert.equal(readFileSync(screens.fsPath, "utf8"), before);
    await step("open");
    assert.match(decodeURIComponent((await step("preview")).preview), /Native note · 漢字/);
    const created = await step("create");
    assert.equal(created.problem, "");
    assert.equal(created.open, false);
    assert.match(created.route, /#\/widgets\/native-note$/);
    const saved = readFileSync(screens.fsPath, "utf8");
    assert.match(saved, /Reusable native note/);
    assert.match(saved, /Native note · 漢字/);
    assert.equal(doc.getText(), saved);
    assert.equal(doc.isDirty, false);
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "undo"), "saved");
    assert.equal(readFileSync(screens.fsPath, "utf8"), before);
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "redo"), "saved");
    assert.equal(readFileSync(screens.fsPath, "utf8"), saved);
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "undo"), "saved");
    assert.equal(readFileSync(screens.fsPath, "utf8"), before);
  });

  it("removes through the native confirmation dialog without changing unrelated source, with exact history", async () => {
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    const project = starboard.projects.all()[0];
    assert.ok(project);
    const before = (await project.host.readAll()).files;
    assert.doesNotMatch(before[SCREENS] ?? "", /^widgets:/m);
    // Deleting the final entry keeps core's canonical empty widgets mapping.
    const empty = { ...before, [SCREENS]: `${before[SCREENS]}widgets: {}\n` };
    const fields = { id: "native-removable", title: "Native removal · 漢字", purpose: "Native removal round trip" };
    const step = async (action: "open" | "create" | "remove-open" | "remove" | "remove-cancel") => JSON.parse(await starboard.panels.testWidget("screen", SCREEN, action, fields)) as { open: boolean; problem: string; route: string };
    await step("open");
    assert.equal((await step("create")).problem, "");
    const created = (await project.host.readAll()).files;
    assert.match(created[SCREENS] ?? "", /Native removal · 漢字/);
    const confirmation = await step("remove-open");
    assert.equal(confirmation.open, true);
    assert.equal(confirmation.problem, "");
    assert.equal((await step("remove-cancel")).open, false);
    assert.deepEqual((await project.host.readAll()).files, created);
    await step("remove-open");
    const removed = await step("remove");
    assert.equal(removed.open, false);
    assert.equal(removed.problem, "");
    assert.match(removed.route, /#\/screens/);
    assert.deepEqual((await project.host.readAll()).files, empty);
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "undo"), "saved");
    assert.deepEqual((await project.host.readAll()).files, created);
    assert.equal((await step("remove-open")).open, true);
    await step("remove-cancel");
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "redo"), "saved");
    assert.deepEqual((await project.host.readAll()).files, empty);
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "undo"), "saved");
    assert.deepEqual((await project.host.readAll()).files, created);
    assert.equal(await starboard.panels.testHistory("screen", SCREEN, "undo"), "saved");
    assert.deepEqual((await project.host.readAll()).files, before);
  });

  it("previews an unsaved widget from authoritative source without granting its candidate a write", async () => {
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    const project = starboard.projects.all()[0];
    assert.ok(project, "no open project");
    const real = (await project.host.readAll()).files;
    const disk = readFileSync(screens.fsPath, "utf8");
    const doc = await vscode.workspace.openTextDocument(screens);
    const buffer = doc.getText();
    const ops: EditOp[] = [{ op: "addWidget", widget: "draft-widget", value: {
      id: "draft-widget", title: "Draft widget", layout: [{ region: "draft", kind: "text", label: "Native draft preview" }],
    } }];
    let next = 8_000_000;
    const ask = (raw: Record<string, unknown>) => starboard.panels.testRequest("screen", SCREEN, { ...raw, id: next++ });
    const forged = { ...real, [SCREENS]: "screens: [forged and invalid\n" };
    const reply = await ask({ type: "core", fn: "previewWidget", args: [forged, ops, "draft-widget", { modes: {} }] });
    assert.equal(reply.ok, true, JSON.stringify(reply));
    const svg = (reply as { value: string }).value;
    assert.match(svg, /<svg/);
    assert.match(svg, /Native draft preview/);
    assert.equal(doc.getText(), buffer, "preview changed the editor buffer");
    assert.equal(readFileSync(screens.fsPath, "utf8"), disk, "preview changed the saved source");
    const candidate = await project.core.edit(real, ops);
    assert.ok(candidate.files[SCREENS]?.includes("draft-widget"));
    const write = await ask({ type: "write", changes: candidate.files });
    assert.equal(write.ok, false, JSON.stringify(write));
    assert.match(write.ok ? "" : write.error, /not a change core worked out/);
    assert.equal(doc.getText(), buffer);
    assert.equal(readFileSync(screens.fsPath, "utf8"), disk);
  });

  describe("a page that forges a write", () => {
    let next = 1_000_000;
    /** ask sends raw as the page would, and is the reply. */
    const ask = (raw: Record<string, unknown>) => starboard.panels.testRequest("screen", SCREEN, { ...raw, id: next++ });
    const files = async () => (await starboard.projects.all()[0]?.host.readAll())?.files ?? {};

    it("cannot write a change with text other than core's edit gave it", async () => {
      const doc = await vscode.workspace.openTextDocument(screens);
      const edit = await ask({ type: "core", fn: "edit", args: [await files(), [purposeOp("Forged")]] });
      assert.equal(edit.ok, true, JSON.stringify(edit));
      const made = (edit as { value: { files: Record<string, string> } }).value.files;
      assert.ok(made[SCREENS]?.includes("purpose: Forged"), JSON.stringify(made));
      const disk = readFileSync(screens.fsPath, "utf8");
      const buffer = doc.getText();
      const forged = Object.fromEntries(Object.entries(made).map(([p, t]) => [p, `${t}\n# Injected by the page.\n`]));
      const reply = await ask({ type: "write", changes: forged });
      assert.equal(reply.ok, false, JSON.stringify(reply));
      assert.match(reply.ok ? "" : reply.error, /not a change core worked out/);
      assert.equal(readFileSync(screens.fsPath, "utf8"), disk);
      assert.equal(doc.getText(), buffer);
      assert.equal(doc.isDirty, false);
    });

    it("cannot write a dry run's result: the canvas's dry runs are never kept", async () => {
      const disk = readFileSync(screens.fsPath, "utf8");
      const dry = await ask({ type: "core", fn: "dryEdit", args: [await files(), [purposeOp("Only asked about")]] });
      assert.equal(dry.ok, true, JSON.stringify(dry));
      const made = (dry as { value: { files: Record<string, string> } }).value.files;
      assert.ok(made[SCREENS]?.includes("purpose: Only asked about"), JSON.stringify(made));
      const reply = await ask({ type: "write", changes: made });
      assert.equal(reply.ok, false, JSON.stringify(reply));
      assert.match(reply.ok ? "" : reply.error, /not a change core worked out/);
      assert.equal(readFileSync(screens.fsPath, "utf8"), disk);
    });

    it("cannot write outside the records, or delete outside generated/", async () => {
      const refused = async (changes: Record<string, string | null>, pattern: RegExp) => {
        const reply = await ask({ type: "write", changes });
        assert.equal(reply.ok, false, JSON.stringify(reply));
        assert.match(reply.ok ? "" : reply.error, pattern);
      };
      await refused({ "../outside.md": "x" }, /not a path inside the project/);
      await refused({ "/etc/hosts": "x" }, /not a path inside the project/);
      await refused({ ".vscode/tasks.json": "{}" }, /not a change core worked out|not under the content root/);
      await refused({ [SCREENS]: null }, /not a change core worked out|deletes only generated pages/);
      assert.equal(existsSync(fileIn(root, ".vscode/tasks.json").fsPath), false);
      assert.ok(existsSync(screens.fsPath));
    });

    it("applies a structural widget repair through the page state while an existing error changes index", async () => {
      await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
      const project = starboard.projects.all()[0];
      assert.ok(project);
      const doc = await vscode.workspace.openTextDocument(screens);
      const original = doc.getText();
      const disk = readFileSync(screens.fsPath, "utf8");
      await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
      const made = await project.core.edit(await files(), [
        { op: "set", screen: SCREEN, path: "", key: "title", value: "Structural repair fixture" },
        { op: "addWidget", value: { id: "structural-fixture", title: "Structural fixture", layout: [{ region: "root", kind: "column", children: [
          { region: "first", kind: "text", label: "First" }, { region: "missing", widget: "not-defined" },
        ] }] } },
      ]);
      const next = made.files[SCREENS];
      assert.ok(next);
      const setBuffer = async (text: string) => {
        const change = new vscode.WorkspaceEdit();
        change.replace(screens, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), text);
        assert.equal(await vscode.workspace.applyEdit(change), true);
      };
      try {
        await setBuffer(next);
        // Earlier forged writes queue re-reads. Start this transaction from
        // an independent page/read rather than racing their old messages.
        starboard.panels.find("screen", SCREEN)?.dispose();
        const from = reports.length;
        await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
        await seen("the new page read the authored fixture", r => r.heading === "Structural repair fixture", from);
        assert.equal(await starboard.panels.testApply("screen", SCREEN, [{ op: "removeRegion", widget: "structural-fixture", path: "layout[0].children[0]" }]), "saved");
        assert.ok(doc.getText().includes("region: missing"));
        assert.ok(!doc.getText().includes("region: first"));
        // Existing unsaved edits remain under the editor's Save command.
        assert.equal(doc.isDirty, true);
        assert.equal(readFileSync(screens.fsPath, "utf8"), disk);
        assert.equal(await doc.save(), true);
        assert.equal(readFileSync(screens.fsPath, "utf8"), doc.getText());
      } finally {
        await setBuffer(original);
        assert.equal(await doc.save(), true);
      }
    });

    it("invalid widget edits and dry runs are refused before any writable result is registered", async () => {
      const project = starboard.projects.all()[0];
      assert.ok(project);
      const doc = await vscode.workspace.openTextDocument(screens);
      const original = doc.getText();
      const disk = readFileSync(screens.fsPath, "utf8");
      const source = await files();
      const invalid = [
        { id: "invalid-cycle", title: "Cycle", layout: [{ region: "root", widget: "invalid-cycle" }] },
        { id: "invalid-roots", title: "Roots", layout: [{ region: "one", kind: "text" }, { region: "two", kind: "text" }] },
      ];
      for (const value of invalid) {
        const ops: EditOp[] = [{ op: "addWidget", value }];
        // The low-level edit remains a source-transform API. The authoring
        // boundary must refuse these canonical files before granting a write.
        const raw = await project.core.edit(source, ops);
        const expected = value.id === "invalid-cycle" ? "widget-cycle" : "schema-invalid";
        assert.ok(raw.diagnostics.some(d => d.severity === "error" && d.rule === expected));
        for (const fn of ["edit", "dryEdit"]) {
          const reply = await ask({ type: "core", fn, args: [{}, ops] });
          assert.equal(reply.ok, false, JSON.stringify(reply));
          assert.match(reply.ok ? "" : reply.error, new RegExp(expected));
          assert.match(reply.ok ? "" : reply.error, /Fix.*try again/);
        }
        const write = await ask({ type: "write", changes: raw.files });
        assert.equal(write.ok, false, JSON.stringify(write));
        assert.match(write.ok ? "" : write.error, /not a change core worked out/);
      }
      assert.equal(doc.getText(), original);
      assert.equal(readFileSync(screens.fsPath, "utf8"), disk);
      assert.equal(doc.isDirty, false);
    });

    it("widget geometry reads the unsaved editor project and ignores forged page files", async () => {
      const doc = await vscode.workspace.openTextDocument(screens);
      const original = doc.getText();
      assert.equal(doc.isDirty, false);
      const real = await files();
      const made = await ask({ type: "core", fn: "edit", args: [real, [{ op: "addWidget", value: {
        id: "geometry-badge", title: "Geometry badge", layout: [{ region: "badge", kind: "text", label: "Workspace badge" }],
      } }]] });
      assert.equal(made.ok, true, JSON.stringify(made));
      const next = (made as { value: { files: Record<string, string> } }).value.files[SCREENS];
      assert.ok(next);
      const setBuffer = async (text: string) => {
        const change = new vscode.WorkspaceEdit();
        change.replace(screens, new vscode.Range(doc.positionAt(0), doc.positionAt(doc.getText().length)), text);
        assert.equal(await vscode.workspace.applyEdit(change), true);
      };
      try {
        await setBuffer(next);
        const forged = { ...real, [SCREENS]: next.replace("Workspace badge", "Forged badge") };
        const reply = await ask({ type: "core", fn: "renderWidgetLayout", args: [forged, "geometry-badge", { modes: {} }] });
        assert.equal(reply.ok, true, JSON.stringify(reply));
        const layout = (reply as { value: { svg: string; regions: { path: string }[] } }).value;
        assert.match(layout.svg, /Workspace badge/);
        assert.doesNotMatch(layout.svg, /Forged badge/);
        assert.deepEqual(layout.regions.map(region => region.path), ["layout[0]"]);
        const sceneReply = await ask({ type: "core", fn: "widgetScene", args: [forged, "geometry-badge", { modes: {} }] });
        assert.equal(sceneReply.ok, true, JSON.stringify(sceneReply));
        const scene = (sceneReply as { value: { widget: string; regions: { label: string }[] } }).value;
        assert.equal(scene.widget, "geometry-badge");
        assert.deepEqual(scene.regions.map(region => region.label), ["Workspace badge"]);
        const modelReply = await ask({ type: "core", fn: "model", args: [real] });
        assert.equal(modelReply.ok, true, JSON.stringify(modelReply));
        const firstScreen = (modelReply as { value: { screens: { id: string; formFactors: string[] }[] } }).value.screens[0];
        assert.ok(firstScreen);
        const screenScene = await ask({ type: "core", fn: "scene", args: [forged, firstScreen.id, firstScreen.formFactors[0] ?? ""] });
        assert.equal(screenScene.ok, true, JSON.stringify(screenScene));
        assert.equal((screenScene as { value: { screen: string } }).value.screen, firstScreen.id);
        assert.equal(doc.getText(), next, "geometry changed the editor buffer");
        assert.equal(readFileSync(screens.fsPath, "utf8"), original, "geometry saved the buffer");
      } finally {
        await setBuffer(original);
        assert.equal(await doc.save(), true);
      }
    });

    it("cannot have core speak of files it forged: core reads the project itself", async () => {
      const real = await files();
      const forged = { ...real, [SCREENS]: (real[SCREENS] ?? "").replace("title: Sign in", "title: Forged by the page") };
      const model = await ask({ type: "core", fn: "model", args: [forged] });
      assert.equal(model.ok, true, JSON.stringify(model));
      const titles = (model as { value: { screens: { title: string }[] } }).value.screens.map((s) => s.title);
      assert.ok(titles.includes("Sign in") && !titles.includes("Forged by the page"), "core modelled the page's files");
    });
  });

  it("refuses a change worked out from text the editor has changed since, and the page reloads", async () => {
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    const doc = await vscode.workspace.openTextDocument(screens);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
    let next = 2_000_000;
    const ask = (raw: Record<string, unknown>) => starboard.panels.testRequest("screen", SCREEN, { ...raw, id: next++ });
    const typed = "\n# Typed in the editor.\n";
    const type = async () => {
      const edit = new vscode.WorkspaceEdit();
      edit.insert(screens, doc.positionAt(doc.getText().length), typed);
      assert.ok(await vscode.workspace.applyEdit(edit));
    };

    // The extension's own check: core's result, worked out before the typing, is not written over it.
    const files = (await starboard.projects.all()[0]?.host.readAll())?.files ?? {};
    const edit = await ask({ type: "core", fn: "edit", args: [files, [purposeOp("Stale")]] });
    assert.equal(edit.ok, true, JSON.stringify(edit));
    const made = (edit as { value: { files: Record<string, string> } }).value.files;
    await type();
    const disk = readFileSync(screens.fsPath, "utf8");
    const reply = await ask({ type: "write", changes: made });
    assert.equal(reply.ok, false, JSON.stringify(reply));
    assert.match(reply.ok ? "" : reply.error, /changed since Starboard read it/);
    assert.ok(doc.getText().endsWith(typed), "the typing is gone");
    assert.ok(!doc.getText().includes("purpose: Stale"));
    assert.equal(readFileSync(screens.fsPath, "utf8"), disk);

    // The page's: its stat of the buffer has moved, so it reads the project again rather than writing.
    await type();
    const outcome = await starboard.panels.testApply("screen", SCREEN, [purposeOp("Second purpose")]);
    assert.equal(outcome, "reloaded");
    assert.ok(doc.getText().endsWith(typed));
    assert.ok(!doc.getText().includes("Second purpose"));
    assert.equal(readFileSync(screens.fsPath, "utf8"), disk);
    await vscode.window.showTextDocument(doc);
    await vscode.commands.executeCommand("workbench.action.files.revert");
  });

  it("reads the project again when screens.yaml is typed in, unsaved", async () => {
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
    const doc = await vscode.workspace.openTextDocument(screens);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });
    const title = "title: Sign in";
    const at = doc.getText().indexOf(title);
    assert.ok(at >= 0);
    const edit = new vscode.WorkspaceEdit();
    edit.replace(screens, new vscode.Range(doc.positionAt(at), doc.positionAt(at + title.length)), "title: Sign in, typed");
    try {
      assert.ok(await vscode.workspace.applyEdit(edit));
      assert.equal(doc.isDirty, true);
      await seen("the typed title", (r) => r.view === "screen" && r.id === SCREEN && r.heading === "Sign in, typed");
    } finally {
      await vscode.window.showTextDocument(doc);
      await vscode.commands.executeCommand("workbench.action.files.revert");
    }
  });

  it("after a refused write, reads the project afresh, says why, and the next edit saves", async () => {
    // A wireframe no screen draws, which Fix removes; typed in, Fix may not delete it.
    const strayPath = "docs/flows/generated/wireframes/stray.phone.svg";
    const stray = fileIn(root, strayPath);
    writeFileSync(stray.fsPath, '<svg xmlns="http://www.w3.org/2000/svg"/>\n');
    try {
      const strayDoc = await vscode.workspace.openTextDocument(stray);
      const typing = new vscode.WorkspaceEdit();
      typing.insert(stray, new vscode.Position(0, 0), "<!-- Typed in the editor. -->\n");
      assert.ok(await vscode.workspace.applyEdit(typing));
      assert.equal(strayDoc.isDirty, true);
      // A page that read the project before the stray file was made has no stamp for it: open one afresh.
      starboard.panels.find("screen", SCREEN)?.dispose();
      await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
      await vscode.window.showTextDocument(strayDoc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true });

      const refusedAt = reports.length;
      assert.equal(await starboard.panels.testFix("screen", SCREEN), "failed");
      assert.equal(strayDoc.isDirty, true);
      assert.ok(existsSync(stray.fsPath), "Fix deleted the typed-in page");

      // The failed reply precedes reread completion; the notice follows it (#151).
      await seen(
        "the refusal as the notice",
        (r) => r.view === "screen" && r.notice.includes(strayPath) && r.notice.includes("read the project again"),
        refusedAt,
      );

      // The Inspector's next edit: not the fix kept to save again with it, so it saves.
      const purpose = "Set after a refused fix";
      assert.equal(await starboard.panels.testApply("screen", SCREEN, [purposeOp(purpose)]), "saved");
      assert.ok(readFileSync(screens.fsPath, "utf8").includes(`purpose: ${purpose}`), "the file has no new purpose");

    } finally {
      const open = vscode.workspace.textDocuments.find((d) => d.uri.toString() === stray.toString());
      if (open?.isDirty) {
        await vscode.window.showTextDocument(open);
        await vscode.commands.executeCommand("workbench.action.files.revert");
      }
      rmSync(stray.fsPath, { force: true });
    }
  });
  it("shows a flow file made while it is open, and drops it once deleted: the page reads the project again", async () => {
    // A fresh page, read before the flow file is made.
    starboard.panels.find("map", "")?.dispose();
    const opened = reports.length;
    await vscode.commands.executeCommand("starboard.openMap");
    await seen("the app map's flows", (r) => r.view === "map" && r.flows.includes(FLOW), opened);
    const made = fileIn(root, "docs/flows/flows/pack-a-bag.md");
    const text = readFileSync(fileIn(root, FLOW_FILE).fsPath, "utf8")
      .replace(`id: ${FLOW}`, "id: pack-a-bag")
      .replace("title: Add an activity", "title: Pack a bag");
    try {
      writeFileSync(made.fsPath, text);
      await seen("the new flow in the app map's page", (r) => r.view === "map" && r.flows.includes("pack-a-bag"), opened);
      const from = reports.length;
      rmSync(made.fsPath);
      await seen("the deleted flow gone from the app map's page", (r) => r.view === "map" && r.flows.includes(FLOW) && !r.flows.includes("pack-a-bag"), from);
    } finally {
      rmSync(made.fsPath, { force: true });
    }
  });

  describe("the flow editor's lint", () => {
    it("lints the text typed in the flow editor, before it is saved", async () => {
      await vscode.commands.executeCommand("starboard.openFlow", FLOW);
      await seen("the flow's title", (r) => r.view === "flow" && r.id === FLOW && r.heading === "Add an activity");
      const disk = readFileSync(fileIn(root, FLOW_FILE).fsPath, "utf8");
      const body = splitFlow(disk).body;
      const before = JSON.parse(await starboard.panels.testLint("flow", FLOW, FLOW, body)) as string[];
      assert.ok(!before.includes("ref-unresolved"), JSON.stringify(before));
      const typed = JSON.parse(await starboard.panels.testLint("flow", FLOW, FLOW, `${body}\nThen @nope.screen.\n`)) as string[];
      assert.ok(typed.includes("ref-unresolved"), `no finding for the typed reference: ${JSON.stringify(typed)}`);
      assert.equal(readFileSync(fileIn(root, FLOW_FILE).fsPath, "utf8"), disk, "the lint saved the flow");
    });

    it("takes from the page only a flow file's text the extension read, never a new path or screens.yaml", async () => {
      await vscode.commands.executeCommand("starboard.openFlow", FLOW);
      let next = 3_000_000;
      const ask = (raw: Record<string, unknown>) => starboard.panels.testRequest("flow", FLOW, { ...raw, id: next++ });
      const real = (await starboard.projects.all()[0]?.host.readAll())?.files ?? {};
      const forgedPath = "docs/flows/flows/forged.md";
      const forged = {
        ...real,
        [FLOW_FILE]: `${real[FLOW_FILE] ?? ""}\nThen @nope.screen.\n`,
        [forgedPath]: (real[FLOW_FILE] ?? "").replace(`id: ${FLOW}`, "id: forged").replace("@trip.timeline", "@forged.screen"),
        [SCREENS]: "screens: [not yaml\n",
      };
      const reply = await ask({ type: "core", fn: "lint", args: [forged] });
      assert.equal(reply.ok, true, JSON.stringify(reply));
      const found = (reply as { value: { diagnostics: { file: string; rule: string }[] } }).value.diagnostics;
      assert.ok(found.some((d) => d.file === FLOW_FILE && d.rule === "ref-unresolved"), `the flow's draft was not linted: ${JSON.stringify(found)}`);
      assert.ok(!found.some((d) => d.file === forgedPath), `core linted a file the extension did not read: ${JSON.stringify(found)}`);
      assert.ok(!found.some((d) => d.file === SCREENS), `core linted the page's screens.yaml: ${JSON.stringify(found)}`);
    });
  });
});

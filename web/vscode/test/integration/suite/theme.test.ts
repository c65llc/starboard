// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A themed wireframe, asked of the extension's core by a panel's page: on
// fixtures.themed (a project linking a design system), renderLayout with a
// theme draws in the design's tokens, and with none, as it always has. A
// theme that is anything but {modes} is refused before core is asked.

import * as assert from "node:assert/strict";

import * as vscode from "vscode";

import type { StarboardApi } from "../../../src/extension.ts";
import { api } from "./helpers.ts";
import { applyCoreResult } from "../../../src/write.ts";

const SCREEN = "auth.sign-in";

describe("theme", () => {
  let starboard: StarboardApi;
  let next = 4_000_000;
  const ask = (raw: Record<string, unknown>) => starboard.panels.testRequest("screen", SCREEN, { ...raw, id: next++ });
  const layout = (...rest: unknown[]) => ask({ type: "core", fn: "renderLayout", args: [{}, SCREEN, "phone", ...rest] });
  const surface = (reply: Awaited<ReturnType<typeof ask>>): string => {
    assert.equal(reply.ok, true, JSON.stringify(reply));
    return (reply as { value: { surface: string } }).value.surface;
  };

  before(async () => {
    starboard = await api();
    await vscode.commands.executeCommand("starboard.openScreen", SCREEN);
  });

  it("draws the dark surface for a dark theme, the base for {modes: {}}, and the neutral one for none", async () => {
    assert.equal(surface(await layout({ modes: { appearance: "dark" } })), "#121212");
    assert.equal(surface(await layout({ modes: {} })), "#fcfcfc");
    assert.equal(surface(await layout()), "#ffffff");
  });

  it("answers render and renderMany in the theme too", async () => {
    const dark = { modes: { appearance: "dark" } };
    const one = await ask({ type: "core", fn: "render", args: [{}, SCREEN, "phone", "", dark] });
    assert.equal(one.ok, true, JSON.stringify(one));
    const many = await ask({ type: "core", fn: "renderMany", args: [{}, [{ screen: SCREEN, formFactor: "phone" }], dark] });
    assert.equal(many.ok, true, JSON.stringify(many));
    const svg = (many as { value: { svg: string }[] }).value[0]?.svg;
    assert.equal(svg, (one as { value: string }).value);
    assert.ok(svg?.includes("#121212"), "the dark surface is not in the svg");
  });

  it("previews unsaved shared widget properties in base, dark and combined dark/compact contexts", async () => {
    const project = starboard.projects.all()[0];
    assert.ok(project, "no themed project");
    const before = (await project.host.readAll()).files;
    const ops = [{ op: "addWidget" as const, widget: "draft-theme", value: {
      id: "draft-theme", title: "Themed draft", layout: [{ region: "content", kind: "row", style: { surface: "surface" },
        children: [{ region: "label", kind: "text", label: "Themed draft", style: { text: "accent" } }],
      }],
    } }];
    const candidate = await project.core.edit(before, ops);
    let previous: string | undefined;
    const contexts: Record<string, string>[] = [{}, { appearance: "dark" }, { appearance: "dark", density: "compact" }];
    for (const modes of contexts) {
      const theme = { modes };
      const reply = await ask({ type: "core", fn: "previewWidget", args: [{}, ops, "draft-theme", theme] });
      assert.equal(reply.ok, true, JSON.stringify(reply));
      const svg = (reply as { value: string }).value;
      const expected = await project.core.renderWidget({ ...before, ...candidate.files }, "draft-theme", theme);
      assert.equal(svg, expected, `native preview dropped ${JSON.stringify(modes)}`);
      if (previous !== undefined) assert.notEqual(svg, previous, "the fixture must distinguish each selected context");
      previous = svg;
      assert.deepEqual((await project.host.readAll()).files, before, "theme preview changed workspace source");
    }
  });

  it("links tokens from authoritative source and grants only the exact computed write", async () => {
    const project = starboard.projects.all()[0];
    assert.ok(project);
    const before = (await project.host.readAll()).files;
    const source = "docs/flows/screens.yaml";
    const contract = "brand/design-system/generated/json/tokens.json";
    assert.ok(before[contract]);
    const contractURI = vscode.Uri.joinPath(project.root, ...contract.split("/"));
    const sourceURI = vscode.Uri.joinPath(project.root, ...source.split("/"));
    try {
      const candidate = await project.core.edit(before, [{op: "addWidget", widget: "native-link", value: {
        id: "native-link", title: "Native link", layout: [{region: "content", kind: "row", style: {surface: "surface"}}],
      }}]);
      await applyCoreResult(project, candidate.files, before);
      const declared = JSON.parse(before[contract] as string);
      declared.tokens["native-link-content-surface"] = {...declared.tokens.surface, widget: "native-link"};
      await vscode.workspace.fs.writeFile(contractURI, Buffer.from(JSON.stringify(declared)));
      const read = (await project.host.readAll()).files;
      const doc = await vscode.workspace.openTextDocument(sourceURI);
      const disk = doc.getText();
      await ask({type: "readAll"});
      const forged = {...read, [source]: "forged and invalid", [contract]: "forged contract"};
      const linked = await ask({type: "core", fn: "linkWidget", args: [forged, "native-link"]});
      assert.equal(linked.ok, true, JSON.stringify(linked));
      const changes = (linked as {value: {files: Record<string, string>}}).value.files;
      assert.match(changes[source] ?? "", /tokens: native-link/);
      assert.match(changes[source] ?? "", /surface: native-link-content-surface/);
      assert.equal(doc.getText(), disk, "computing a link must not write");
      const refused = await ask({type: "write", changes: {...changes, [source]: `${changes[source]}\n# forged\n`}});
      assert.equal(refused.ok, false, "an altered link result must never be admitted");
      assert.equal(doc.getText(), disk);
      // The refusal tells the real page to reread; obtain a fresh exact grant.
      const fresh = await ask({type: "core", fn: "linkWidget", args: [{}, "native-link"]});
      assert.equal(fresh.ok, true, JSON.stringify(fresh));
      const written = await ask({type: "write", changes: (fresh as {value: {files: Record<string, string>}}).value.files});
      assert.equal(written.ok, true, JSON.stringify(written));
      assert.match(doc.getText(), /surface: native-link-content-surface/);
      const again = await ask({type: "core", fn: "linkWidget", args: [{}, "native-link"]});
      assert.equal(again.ok, true, JSON.stringify(again));
      assert.deepEqual((again as {value: {files: Record<string, string>}}).value.files, {});
    } finally {
      await vscode.workspace.fs.writeFile(contractURI, Buffer.from(before[contract] as string));
      await applyCoreResult(project, {[source]: before[source] as string}, (await project.host.readAll()).files);
    }
  });

  it("refuses a theme with a field besides modes, and one that is not a theme", async () => {
    for (const bad of [{ modes: {}, extra: 1 }, { modes: { appearance: 1 } }, {}, "dark", null]) {
      const reply = await layout(bad);
      assert.equal(reply.ok, false, JSON.stringify(bad));
      assert.match(reply.ok ? "" : reply.error, /renderLayout takes/);
    }
  });
});

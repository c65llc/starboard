// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The panel's core proxy: a theme goes last in the positional arguments.

import type { Theme } from "@c65llc/starboard-core";
import { describe, expect, it } from "vitest";

import { proxyCore } from "../../src/core-proxy.ts";
import type { Channel } from "../../src/host/vscode.ts";

function sent() {
  const msgs: { type: string; fn: string; args: unknown[] }[] = [];
  const channel = {
    request: (msg: { type: string; fn: string; args: unknown[] }) => {
      msgs.push(msg);
      return Promise.resolve(null);
    },
  } as unknown as Channel;
  return { core: proxyCore(channel), msgs };
}

const dark: Theme = { modes: { appearance: "dark" } };

describe("proxyCore's theme", () => {
  it("renders with a theme and no region by sending an empty region", async () => {
    const { core, msgs } = sent();
    await core.render({}, "a.b", "phone", undefined, dark);
    expect(msgs[0]?.args).toEqual([{}, "a.b", "phone", "", dark]);
  });

  it("renders with a region and a theme, the theme last", async () => {
    const { core, msgs } = sent();
    await core.render({}, "a.b", "phone", "layout[0]", dark);
    expect(msgs[0]?.args).toEqual([{}, "a.b", "phone", "layout[0]", dark]);
  });

  it("sends playMotion's theme only when there is one", async () => {
    const { core, msgs } = sent();
    await core.playMotion({});
    await core.playMotion({}, dark);
    expect(msgs.map((m) => [m.fn, m.args])).toEqual([["playMotion", [{}]], ["playMotion", [{}, dark]]]);
  });

  it("sends a state last, with null for a theme it lacks", async () => {
    const { core, msgs } = sent();
    await core.render({}, "a.b", "phone", undefined, undefined, "busy");
    await core.render({}, "a.b", "phone", "r", dark, "busy");
    await core.renderLayout({}, "a.b", "phone", undefined, "busy");
    await core.renderLayout({}, "a.b", "phone", dark, "busy");
    await core.renderLayout({}, "a.b", "phone", undefined, "");
    expect(msgs.map((m) => m.args)).toEqual([
      [{}, "a.b", "phone", "", null, "busy"],
      [{}, "a.b", "phone", "r", dark, "busy"],
      [{}, "a.b", "phone", null, "busy"],
      [{}, "a.b", "phone", dark, "busy"],
      [{}, "a.b", "phone"],
    ]);
  });

  it("sends renderLayout, renderMany, walkthrough and renderWidget's theme last, and nothing extra without one", async () => {
    const { core, msgs } = sent();
    const reqs = [{ screen: "a.b", formFactor: "" }];
    await core.renderLayout({}, "a.b", "phone", dark);
    await core.renderMany({}, reqs, dark);
    await core.render({}, "a.b", "phone");
    await core.render({}, "a.b", "phone", "r");
    await core.renderLayout({}, "a.b", "phone");
    await core.renderMany({}, reqs);
    await core.walkthrough({}, "f", "phone", dark);
    await core.walkthrough({}, "f", "phone");
    await core.renderWidget({}, "w", dark);
    await core.renderWidget({}, "w");
    expect(msgs.map((m) => m.args)).toEqual([
      [{}, "a.b", "phone", dark],
      [{}, reqs, dark],
      [{}, "a.b", "phone"],
      [{}, "a.b", "phone", "r"],
      [{}, "a.b", "phone"],
      [{}, reqs],
      [{}, "f", "phone", dark],
      [{}, "f", "phone"],
      [{}, "w", dark],
      [{}, "w"],
    ]);
  });
  it("forwards widget geometry with the exact method and optional theme", async () => {
    const { core, msgs } = sent();
    await core.renderWidgetLayout({}, "toolbar");
    await core.renderWidgetLayout({}, "toolbar", dark);
    expect(msgs).toEqual([
      { type: "core", fn: "renderWidgetLayout", args: [{}, "toolbar"] },
      { type: "core", fn: "renderWidgetLayout", args: [{}, "toolbar", dark] },
    ]);
  });

});


describe("authoritative authoring validation", () => {
  it("delegates a validated edit to the extension without modelling a page-supplied candidate", async () => {
    const { core, msgs } = sent();
    const ops = [{ op: "removeRegion" as const, widget: "toolbar", path: "layout[0].children[0]" }];
    await core.editValidated({ "screens.yaml": "page-supplied" }, ops);
    expect(msgs).toEqual([{ type: "core", fn: "edit", args: [{ "screens.yaml": "page-supplied" }, ops] }]);
  });
});

it("forwards screen and widget scenes with exact optional-theme arguments", async () => {
 const { core, msgs } = sent();
 await core.scene({}, "a.b", "");
 await core.scene({}, "a.b", "phone", dark);
 await core.widgetScene({}, "badge");
 await core.widgetScene({}, "badge", dark);
 expect(msgs).toEqual([
  {type: "core", fn: "scene", args: [{}, "a.b", ""]},
  {type: "core", fn: "scene", args: [{}, "a.b", "phone", dark]},
  {type: "core", fn: "widgetScene", args: [{}, "badge"]},
  {type: "core", fn: "widgetScene", args: [{}, "badge", dark]},
 ]);
});

it("sends candidate widget preview operations with the exact optional theme to the authoritative host", async () => {
  const { core, msgs } = sent();
  const ops = [{ op: "addWidget" as const, value: { id: "draft-widget" } }];
  await core.previewWidget({}, ops, "draft-widget");
  await core.previewWidget({}, ops, "draft-widget", dark);
  expect(msgs).toEqual([
    { type: "core", fn: "previewWidget", args: [{}, ops, "draft-widget"] },
    { type: "core", fn: "previewWidget", args: [{}, ops, "draft-widget", dark] },
  ]);
});

it("forwards a widget token link to the authoritative extension without changing the supplied snapshot", async () => {
  const { core, msgs } = sent();
  const files = Object.freeze({"screens.yaml": "untrusted panel snapshot"});
  await core.linkWidget(files, "price-card");
  expect(msgs).toEqual([{type: "core", fn: "linkWidget", args: [files, "price-card"]}]);
  expect(files["screens.yaml"]).toBe("untrusted panel snapshot");
});

it("refuses project initialization without sending an out-of-workspace panel call", async () => {
  const { core, msgs } = sent();
  await expect(core.init(["web"])).rejects.toThrow(/Use the desktop app or an editable browser/);
  expect(msgs).toEqual([]);
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

// Starboard's ShellHost (src/shell-adapter.ts): what the shared shell shows
// of Starboard, and that the desktop app's opening goes through the store.

import { signal } from "@preact/signals";
import { render } from "preact";
import type { Model, Region, Screen } from "@c65llc/starboard-core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { flowPreviewIssue } from "../../src/flows/preview-state.ts";
import { keepDraft } from "../../src/drafts.ts";
import { hrefFor, route } from "../../src/router.ts";
import { chosen, saveStatus } from "../../src/screens/editor.ts";
import { shellHost, starboardStudioEntries } from "../../src/shell-adapter.ts";
import { studioBridge } from "../../src/state/studio.ts";
import { app, nativeOpener, nativeRecentsChanged, registerPendingDraft } from "../../src/store.ts";
import type { NativeOpener } from "../../src/host/host.ts";

/** cancelling is a desktop opener whose folder dialog is cancelled. */
const cancelling = (): NativeOpener => ({
  kind: "tauri",
  pick: () => Promise.resolve(null),
  recents: () => Promise.resolve([]),
  reopen: () => Promise.reject(new Error("not in this test")),
  arg: () => Promise.resolve(null),
});

afterEach(() => {
  nativeOpener.value = null;
  render(null, document.body);
});

describe("Starboard's shell host", () => {
  it("names Starboard and its links", () => {
    expect(shellHost.name).toBe("Starboard");
    expect(shellHost.projectFile).toBe("starboard.yaml");
    expect(shellHost.docs).toBe("https://starboard.uijig.com");
    expect(shellHost.source).toBe("https://github.com/c65llc/starboard");
    expect(shellHost.openFolderKbd).toBe("⌘O");
  });

  it("says what a link followed here opens, for the start screen", () => {
    const at = route.value;
    for (const [to, words] of [
      [{ name: "screens", screen: "trip.map" }, "the screen trip.map"],
      [{ name: "play", screen: "trip.map" }, "the screen trip.map"],
      [{ name: "map", screen: "trip.map" }, "the screen trip.map"],
      [{ name: "flowEdit", flow: "plan" }, "the flow plan"],
      [{ name: "flowWalk", flow: "plan" }, "the flow plan"],
      [{ name: "widgets", widget: "row" }, "the widget row"],
      [{ name: "screens" }, null],
      [{ name: "gallery" }, null],
    ] as const) {
      route.value = to as typeof route.value;
      expect(shellHost.linkedTo()).toBe(words);
    }
    route.value = at;
  });

  it("switches between the four views, and Problems opens over the one showing", () => {
    expect(shellHost.views.map((v) => [v.label, hrefFor(v.to)])).toEqual([
      ["Gallery", "#/gallery"],
      ["Screens", "#/screens"],
      ["Flows", "#/flows"],
      ["App map", "#/map"],
    ]);
    expect(shellHost.problems).toEqual({ to: { ...route.value, problems: true }, isView: false });
  });

  it("jumps to a region in a displayed override when every form factor overrides the shared layout", () => {
    const region = (name: string, path: string): Region => ({
      name, path, kind: "field", label: name, to: "", requires: "", status: "",
      platformNote: "", width: "", widget: "", inWidget: "", style: {}, set: {},
      children: [], items: [], item: null, empty: null, line: 1,
    });
    const screen: Screen = {
      id: "auth.sign-in",
      title: "Sign in",
      area: "auth",
      purpose: "",
      presentation: "push",
      status: { ios: "shipped" },
      platforms: ["ios"],
      formFactors: ["phone"],
      states: [],
      layout: [region("email", "layout[0]"), region("shared-only", "layout[1]")],
      layouts: { phone: [region("email", "layouts.phone[0]")] },
      edges: [],
      files: {},
      line: 1,
    };
    const model: Model = {
      screens: [screen], flows: [], areas: ["auth"], idPattern: "", refPattern: "", flowIdPattern: "",
      flowKeys: [], kinds: ["field"], presentations: ["push"], widgets: [], styleRoles: [], kindInfo: [],
    };
    const savedRoute = route.peek();
    const savedUrl = location.href;
    try {
      app.model.value = model;
      const entries = starboardStudioEntries();
      expect(entries.map(entry => entry.id)).toEqual(["auth.sign-in", "auth.sign-in#email"]);
      entries.find(entry => entry.id === "auth.sign-in#email")?.run();
      expect(chosen.value?.formFactor).toBe("phone");
      expect(app.selection.value).toEqual({ screen: "auth.sign-in", region: "layouts.phone[0]" });
    } finally {
      app.model.value = null;
      app.selection.value = {};
      chosen.value = null;
      history.replaceState({}, "", savedUrl);
      route.value = savedRoute;
    }
  });

  it("surfaces a visible flow preview failure in desktop Problems and returns to that editor", () => {
    const previousRoute = route.peek();
    studioBridge.value = {
      projectPath: () => null,
      persistence: () => ({ label: "Example Sandbox", detail: "Example changes stay in memory." }),
    };
    try {
      route.value = { name: "flowEdit", flow: "add-activity" };
      flowPreviewIssue.value = "add-activity";
      expect(shellHost.studio?.status?.()).toEqual({
        text: "1 preview error",
        label: "Flow diagram preview unavailable",
        tone: "error",
      });
      expect(shellHost.problems.to).toEqual({ name: "flowEdit", flow: "add-activity" });

      route.value = { name: "gallery" };
      expect(shellHost.problems.to).toEqual({ name: "gallery", problems: true });
      route.value = { name: "gallery", problems: true };
      expect(shellHost.problems.to).toEqual({ name: "gallery" });
      expect(shellHost.studio?.status?.()).toBeUndefined();
    } finally {
      flowPreviewIssue.value = null;
      studioBridge.value = null;
      route.value = previousRoute;
    }
  });

  it("says the view under the name, and View only for a view-only project", () => {
    expect(app.model.value).toBeNull();
    expect(shellHost.subtitle({ name: "flows" }, false)).toBe("Flows");
    expect(shellHost.subtitle({ name: "flowEdit", flow: "x" }, true)).toBe("View only · Flows");
    expect(shellHost.subtitle({ name: "notFound" }, true)).toBe("View only");
  });

  it("offers New Screen… and the project commands only with a project open", () => {
    expect(shellHost.commands()).toEqual([]);
    expect(shellHost.nativeMenu).toBeNull();
  });

  it("counts a recent project's screens and flows", () => {
    expect(shellHost.recentCounts({ screens: 3, flows: 2, errors: 0, warnings: 0 })).toBe("3 screens · 2 flows");
  });

  it("draws an external link as a link, or as its label and URL in the desktop app", () => {
    const { ExternalLink } = shellHost;
    render(ExternalLink({ href: "https://example.test", external: true, children: "Docs" }), document.body);
    expect(document.body.innerHTML).toBe('<a href="https://example.test">Docs</a>');
    render(ExternalLink({ href: "https://example.test", external: false, children: "Docs" }), document.body);
    expect(document.body.textContent).toBe("Docs: https://example.test");
    expect(document.body.querySelector("a")).toBeNull();
  });

  it("is the desktop app's while a NativeOpener is installed", () => {
    expect(shellHost.desktop()).toBeNull();
    const opener = cancelling();
    nativeOpener.value = opener;
    expect(shellHost.desktop()).toBe(opener);
    expect(shellHost.notice()).toBeNull();
    expect(shellHost.pendingChanges()).toBe(0);
    // What is typed and not saved is lost with the project too, so closing it asks.
    keepDraft("a form", "typed");
    expect(shellHost.pendingChanges()).toBe(1);
    keepDraft("a form", undefined);
  });

  it("says Recent may have changed after a desktop open is cancelled", async () => {
    nativeOpener.value = cancelling();
    const before = shellHost.desktopRecentsChanged();
    await shellHost.openDesktopFolder();
    expect(shellHost.desktopRecentsChanged()).not.toBe(before);
    expect(nativeRecentsChanged.value).toBe((before as number) + 1);
  });

  it("gives History every file people write, under a content root named generated too", () => {
    const { files, host } = app;
    const was = [files.value, host.value] as const;
    host.value = { content: "generated" } as typeof host.value;
    files.value = { "starboard.yaml": "c", "generated/screens.yaml": "s", "generated/generated/map.md": "m", ".starboard/base/x.yaml": "b" };
    try {
      expect(shellHost.history.files()).toEqual({ "starboard.yaml": "c", "generated/screens.yaml": "s" });
    } finally {
      [files.value, host.value] = was;
    }
  });

  it("gives History only what the app may write: no code, screenshots or vocabularies the project names, nor hidden folders", () => {
    const { files, host } = app;
    const was = [files.value, host.value] as const;
    host.value = { content: "docs/flows", listedOnly: () => new Set(["docs/flows/shot.png", "src/App.tsx"]) } as unknown as typeof host.value;
    files.value = { "starboard.yaml": "c", "docs/flows/screens.yaml": "s", "docs/flows/shot.png": "", "docs/flows/.git/x": "x", "src/App.tsx": "", "tokens/words.yaml": "w" };
    try {
      expect(shellHost.history.files()).toEqual({ "starboard.yaml": "c", "docs/flows/screens.yaml": "s" });
      host.value = null;
      expect(shellHost.history.files()).toEqual({ "starboard.yaml": "c", "docs/flows/screens.yaml": "s", "docs/flows/shot.png": "" });
    } finally {
      [files.value, host.value] = was;
    }
  });

  it("restores no file an editor holds unsaved text of, which it would save over the restored one", async () => {
    const restored = vi.spyOn(app, "applyRestore").mockResolvedValue("saved");
    const flow = "docs/flows/flows/plan.md";
    const isTyped = signal(true);
    const release = registerPendingDraft(isTyped, flow);
    try {
      expect(await shellHost.history.restore("Restore Version", { [flow]: "a" }, {})).toMatch(`Not restored: what you typed in ${flow} is not saved yet.`);
      expect(restored).not.toHaveBeenCalled();
      expect(await shellHost.history.restore("Restore Version", { "starboard.yaml": "a" }, {})).toBeNull();
      isTyped.value = false;
      expect(await shellHost.history.restore("Restore Version", { [flow]: "a" }, {})).toBeNull();
    } finally {
      release();
      restored.mockRestore();
      saveStatus.value = null;
    }
  });

  it("says a version was restored, over whatever undo said last, and why when it was not", async () => {
    const restored = vi.spyOn(app, "applyRestore").mockResolvedValue("saved");
    try {
      saveStatus.value = "Can't undo Insert Region";
      expect(await shellHost.history.restore("Restore Version", { "starboard.yaml": "a" }, {})).toBeNull();
      expect(saveStatus.value).toBe("Restored");
      app.notice.value = "Not saved: the disk is full.";
      restored.mockResolvedValue("failed");
      expect(await shellHost.history.restore("Restore Version", { "starboard.yaml": "a" }, {})).toBe("Not saved: the disk is full.");
    } finally {
      restored.mockRestore();
      app.notice.value = null;
      saveStatus.value = null;
    }
  });
});

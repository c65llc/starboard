// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

// Starboard's ShellHost (src/shell-adapter.ts): what the shared shell shows
// of Starboard, and that the desktop app's opening goes through the store.

import { render } from "preact";
import { afterEach, describe, expect, it } from "vitest";

import { hrefFor } from "../../src/router.ts";
import { shellHost } from "../../src/shell-adapter.ts";
import { app, nativeOpener, nativeRecentsChanged } from "../../src/store.ts";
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

  it("switches between the four views, and Problems opens Screens", () => {
    expect(shellHost.views.map((v) => [v.label, hrefFor(v.to)])).toEqual([
      ["Gallery", "#/gallery"],
      ["Screens", "#/screens"],
      ["Flows", "#/flows"],
      ["App map", "#/map"],
    ]);
    expect(shellHost.problems).toEqual({ to: { name: "screens" }, isView: false });
  });

  it("says the view under the name, and View only for a view-only project", () => {
    expect(app.model.value).toBeNull();
    expect(shellHost.subtitle({ name: "flows" }, false)).toBe("Flows");
    expect(shellHost.subtitle({ name: "flowEdit", flow: "x" }, true)).toBe("View only · Flows");
    expect(shellHost.subtitle({ name: "notFound" }, true)).toBe("View only");
  });

  it("offers New Screen… only with a model, and nothing after Recent", () => {
    expect(shellHost.menuFirst()).toEqual([]);
    expect(shellHost.menuAfterRecent()).toEqual([]);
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
  });

  it("says Recent may have changed after a desktop open is cancelled", async () => {
    nativeOpener.value = cancelling();
    const before = shellHost.desktopRecentsChanged();
    await shellHost.openDesktopFolder();
    expect(shellHost.desktopRecentsChanged()).not.toBe(before);
    expect(nativeRecentsChanged.value).toBe((before as number) + 1);
  });
});

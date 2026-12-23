// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// git-saved.ts against indexes git itself writes, in each format version.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { gitSaved, savedInIndex } from "../../src/git-saved.ts";
import { MemoryHost } from "../../src/host/memory.ts";

const FLOW = "docs/flows/flows/plan-a-trip.md";
const TEXT = "---\nid: plan-a-trip\n---\n\n1. Naïve step\n";
let dir: string;

const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.fsmonitor=false", ...args], { cwd: dir, stdio: "pipe", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
const put = (path: string, text: string) => {
  mkdirSync(join(dir, path, ".."), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const index = () => new Uint8Array(readFileSync(join(dir, ".git/index")));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "starboard-git-"));
  git("init", "-q");
  // Neighbours whose names share a start and vary in length, so every padding and prefix case comes up.
  for (let i = 0; i < 12; i++) put(`docs/flows/flows/plan-${"x".repeat(i)}.md`, `${i}\n`);
  put("starboard.yaml", "version: 1\n");
  put("zz/last.txt", "z\n");
  put(FLOW, TEXT);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe.each([2, 4])("git's index, version %i", (version) => {
  beforeEach(() => {
    git("add", "-A");
    git("update-index", "--index-version", String(version));
    expect(index()[7]).toBe(version);
  });

  it("knows a file git has as it is now, one changed since, and one it has never had", async () => {
    expect(await savedInIndex(index(), FLOW, TEXT)).toBe("saved");
    expect(await savedInIndex(index(), "zz/last.txt", "z\n")).toBe("saved");
    expect(await savedInIndex(index(), FLOW, `${TEXT}More\n`)).toBe("changed");
    expect(await savedInIndex(index(), "docs/flows/flows/new.md", TEXT)).toBe("untracked");
    // A committed file is in the index as an added one is.
    git("commit", "-qm", "x");
    expect(await savedInIndex(index(), FLOW, TEXT)).toBe("saved");
  });

  it("takes a file checked out with CRLF as the LF text git holds", async () => {
    expect(await savedInIndex(index(), FLOW, TEXT.replaceAll("\n", "\r\n"))).toBe("saved");
  });
});

it("reads version 3, and does not take a file only marked to be added as saved", async () => {
  git("add", "starboard.yaml");
  git("add", "-N", FLOW);
  expect(index()[7]).toBe(3);
  expect(await savedInIndex(index(), FLOW, TEXT)).toBe("changed");
  expect(await savedInIndex(index(), "starboard.yaml", "version: 1\n")).toBe("saved");
});

it("says a file in an unresolved merge is changed", async () => {
  git("add", "-A");
  git("commit", "-qm", "base");
  git("checkout", "-qb", "other");
  put(FLOW, "theirs\n");
  git("commit", "-qam", "theirs");
  git("checkout", "-q", "-");
  put(FLOW, "ours\n");
  git("commit", "-qam", "ours");
  expect(() => git("merge", "-q", "other")).toThrow();
  expect(await savedInIndex(index(), FLOW, "theirs\n")).toBe("changed");
});

describe("gitSaved", () => {
  const host = (gitIndex?: () => Promise<Uint8Array | null>) => Object.assign(new MemoryHost({ [FLOW]: TEXT }, { name: "p" }), gitIndex ? { gitIndex } : {});

  it("cannot tell with no index, a host that cannot look, or an index it does not know", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await gitSaved(host(), FLOW, TEXT)).toBe("unknown");
    expect(await gitSaved(host(() => Promise.resolve(null)), FLOW, TEXT)).toBe("unknown");
    expect(await gitSaved(host(() => Promise.reject(new Error("denied"))), FLOW, TEXT)).toBe("unknown");
    expect(await gitSaved(host(() => Promise.resolve(new Uint8Array([1, 2, 3]))), FLOW, TEXT)).toBe("unknown");
    git("add", "-A");
    git("update-index", "--split-index");
    expect(await gitSaved(host(() => Promise.resolve(index())), FLOW, TEXT)).toBe("unknown");
  });

  it("cannot tell in a repository of SHA-256 objects", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    rmSync(join(dir, ".git"), { recursive: true });
    git("init", "-q", "--object-format=sha256");
    git("add", "-A");
    expect(await gitSaved(host(() => Promise.resolve(index())), FLOW, TEXT)).toBe("unknown");
  });

  it("asks a host that can ask git itself, unless the file on disk is not the text the app holds", async () => {
    const asked = vi.fn(async () => "saved" as const);
    const desktop = (read?: () => Promise<string | null>) => Object.assign(host(), { gitSaved: asked, read });
    expect(await gitSaved(desktop(async () => TEXT), FLOW, TEXT)).toBe("saved");
    expect(await gitSaved(desktop(), FLOW, TEXT)).toBe("saved");
    asked.mockClear();
    // As after a save that failed: git has what is on disk, not what was typed.
    expect(await gitSaved(desktop(async () => TEXT), FLOW, "typed\n")).toBe("changed");
    expect(await gitSaved(desktop(async () => null), FLOW, TEXT)).toBe("changed");
    expect(asked).not.toHaveBeenCalled();
  });

  it("reads the index the host gives", async () => {
    git("add", "-A");
    expect(await gitSaved(host(() => Promise.resolve(index())), FLOW, TEXT)).toBe("saved");
  });
});

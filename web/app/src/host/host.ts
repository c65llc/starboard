// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A Host is where a project's files live. Everything in the app that reads
// or writes a file goes through one, so other shells (Tauri, VS Code) can
// supply their own. Five ship here: fsaccess (a folder opened with the
// File System Access API, read and write), readonly (a folder picked or
// dropped where that API is missing; edits collect as downloads), memory
// (tests and the bundled example), vscode (the VS Code extension's
// panel, whose files the extension reads and writes) and tauri (the
// desktop app's window, whose files its Rust side reads and writes).

import type { Files, ScopeResult } from "@c65llc/starboard-core";
import type { GitSaved } from "../git-saved.ts";
import type { ProjectCommands } from "./project-commands.ts";

export type { Files };

/** A file's modified time (ms since the epoch, or a host's own counter) and size in bytes. */
export interface Stamp {
  mtime: number;
  size: number;
}

export interface Host {
  kind: "fsaccess" | "readonly" | "memory" | "vscode" | "tauri";
  /** Native fixed commands on this registered root; absent on other hosts. */
  projectCommands?: ProjectCommands;
  /**
   * Save an exported SVG through the host's user-selected save dialog, outside
   * project writes/history. True means saved; false means the user cancelled.
   * The caller supplies a suggested basename, never a destination path.
   */
  exportSvg?(filename: string, svg: string): Promise<boolean>;
  /** The project folder's name, shown in the header. */
  name: string;
  /** The content root as the host last read it; DEFAULT_CONTENT when absent. */
  readonly content?: string;
  /** Whether write changes the files themselves; false collects them for download. */
  canWrite: boolean;
  /** Whether write takes only what core worked out for this host, and the exact way back from it: the editor's panel. An undo there makes no pages again. */
  readonly writesOnlyCoreChanges?: boolean;
  /**
   * The project's files: starboard.yaml, the content root, the vocabulary
   * files, and (by name, as "") the files under roots and each screen's
   * files and screenshots, which lint only checks exist.
   */
  readAll(): Promise<Files>;
  /**
   * One file's text now, or null when it does not exist; absent when the
   * host can only read the whole project (readAll).
   */
  read?(path: string): Promise<string | null>;
  /** The file's stamp now, or null when it does not exist. */
  stat(path: string): Promise<Stamp | null>;
  /**
   * Writes each file; a null value deletes it. Deleting anything but a
   * generated page or a flow is refused with DeletionRefusedError, and
   * nothing of that call is written; but a file this host created, which
   * still holds what it wrote there, may go too (undoing its creation).
   * label names the change, for a host that keeps a history.
   */
  write(changes: Record<string, string | null>, label?: string): Promise<void>;
  /**
   * The bytes of the git index of the repository the project folder is the
   * top of (.git/index), or null when there is none the host may read: the
   * folder is not a repository's top, or Git access is off. Absent where a
   * host cannot look. git-saved.ts reads it before a flow is deleted.
   */
  gitIndex?(): Promise<Uint8Array | null>;
  /** What git has of the file at path as it is on disk, for a host that can ask git's index itself (the desktop app). */
  gitSaved?(path: string): Promise<GitSaved>;
  /**
   * The paths the last readAll listed by name only (as ""), which the app
   * never writes and so need no stamp; absent when every file is read in full.
   */
  listedOnly?(): ReadonlySet<string>;
}

/** A recent project as a native shell lists it: its path on the machine, its folder's name, when it was last opened (ms). */
export interface NativeRecent {
  path: string;
  name: string;
  openedAt: number;
}

/**
 * A native shell's own ways to open a project: the desktop app's, which
 * src/desktop.tsx installs (store.ts nativeOpener); in the browser there is
 * none. Each opens only a folder the user named: through the shell's
 * folder dialog (null when they cancel), from its recent list, or as the
 * folder the app was started with (null when there was none).
 */
export interface NativeOpener {
  readonly kind: "tauri";
  /** Create the core starter plan in a native-selected empty folder; null on cancellation. */
  createProject?(files: Files): Promise<Host | null>;
  pick(): Promise<Host | null>;
  recents(): Promise<NativeRecent[]>;
  reopen(path: string): Promise<Host>;
  arg(): Promise<Host | null>;
}

/**
 * CliSetup is the desktop app's offer to put its command line tool on
 * PATH (src-tauri/src/cli.rs), for the start screen.
 */
export interface CliSetup {
  /** offered is whether the CLI is still to be installed. */
  offered(): Promise<boolean>;
  /** install is Install Command Line Tools…: the app's own dialogs ask first and say how it went. */
  install(): Promise<void>;
  /** onInstalled runs handler each time the CLI is installed; it resolves to the stop. */
  onInstalled(handler: () => void): Promise<() => void>;
}

/** Asks core which of a folder's files the project uses (StarboardCore.scope). */
export type ScopeFn = (files: Files) => Promise<ScopeResult>;

/** The content root when the folder has not been scoped yet. */
export const DEFAULT_CONTENT = "docs/flows";

export const CONFIG_FILE = "starboard.yaml";

/** A write tried to delete a file that is neither a generated page nor a flow. */
export class DeletionRefusedError extends Error {
  override name = "DeletionRefusedError";
  readonly path: string;
  constructor(path: string) {
    super(
      `Starboard deletes only generated pages and flows, under the content root's generated/ and flows/ folders; ` +
        `${path} was not deleted. Delete it yourself if you meant to.`,
    );
    this.path = path;
  }
}

/**
 * A write would change the vendored copy of the base starboard.yaml extends
 * (.starboard/base/) or the lock that records it: only `starboard extends
 * vendor`, run with the CLI, writes those.
 */
export class VendorWriteRefusedError extends Error {
  override name = "VendorWriteRefusedError";
  readonly path: string;
  constructor(path: string) {
    super(
      `${path} is the vendored copy of the base this project extends, which Starboard never edits; ` +
        `change the base in its own repository, then run \`starboard extends update\` with the CLI.`,
    );
    this.path = path;
  }
}

/** VENDOR_DIR is the folder of the vendored base copies (project.VendorDir), with a trailing slash. */
export const VENDOR_DIR = ".starboard/base/";

/** LOCK_FILE is the lock that records the vendored base (project.LockFile). */
export const LOCK_FILE = "starboard.lock.json";

/** A path from a host's caller is not a project-relative slash path. */
export class InvalidPathError extends Error {
  override name = "InvalidPathError";
  readonly path: string;
  constructor(path: string) {
    super(`${JSON.stringify(path)} is not a path inside the project; use a relative path written with /.`);
    this.path = path;
  }
}

/** The folder holds no starboard.yaml. */
export class NoProjectError extends Error {
  override name = "NoProjectError";
  constructor(folder: string) {
    super(
      `${folder} has no starboard.yaml, so it is not a Starboard project. ` +
        `Choose the folder that holds starboard.yaml, or run \`starboard init\` in it first.`,
    );
  }
}

/** checkPath throws InvalidPathError unless path is a clean project-relative slash path. */
export function checkPath(path: string): void {
  const parts = path.split("/");
  if (path === "" || path.includes("\\") || parts.some((p) => p === "" || p === "." || p === "..")) {
    throw new InvalidPathError(path);
  }
}

/**
 * inContent reports whether path belongs to the content root content, as
 * core's Scope has it: anything under it, or, when content is "." (the
 * project folder itself), screens.yaml and whatever is under flows/ and
 * generated/ at the top.
 */
export function inContent(path: string, content: string): boolean {
  if (content === ".") return path === "screens.yaml" || path.startsWith("flows/") || path.startsWith("generated/");
  return path.startsWith(`${content}/`);
}

/** isGenerated reports whether path is a page core generates from the others: under the generated/ folder of the content root content, which may itself be named generated. */
export function isGenerated(path: string, content: string): boolean {
  return path.startsWith(content === "." ? "generated/" : `${content}/generated/`);
}

/** mayDelete reports whether path is a file Starboard deletes: a generated page, or a flow's Markdown. */
function mayDelete(path: string, content: string): boolean {
  const under = (folder: string) => path.startsWith(content === "." ? `${folder}/` : `${content}/${folder}/`);
  return isGenerated(path, content) || (under("flows") && path.endsWith(".md"));
}

/**
 * checkChanges validates a write before any of it happens: every path is
 * clean, none is the vendored base or its lock, and only generated pages,
 * flows and files the host created itself (isOwn) are deleted.
 */
export function checkChanges(changes: Record<string, string | null>, content: string, isOwn: (path: string) => boolean = () => false): void {
  for (const [path, value] of Object.entries(changes)) {
    checkPath(path);
    if (path === LOCK_FILE || path.startsWith(VENDOR_DIR)) throw new VendorWriteRefusedError(path);
    if (value === null && !mayDelete(path, content) && !isOwn(path)) throw new DeletionRefusedError(path);
  }
}

/**
 * A project folder as selectFiles reads it: the files under a directory,
 * whether one path is a file, and one file's text.
 */
export interface Tree {
  /**
   * Every file under dir ("." for the whole folder) as a project-relative
   * slash path, skipping SKIPPED_DIRS; none when dir is missing or a file.
   */
  walk(dir: string): Promise<string[]>;
  /** Whether path is a file. */
  isFile(path: string): Promise<boolean>;
  /** The text of a file walk or isFile found. */
  read(path: string): Promise<string>;
}

/**
 * Folders a walk skips anywhere: version control, never project files.
 * node_modules is not among them: the CLI globs a root's screenFiles into
 * it, so lint would differ; it is walked only when a root reaches it.
 */
export const SKIPPED_DIRS: ReadonlySet<string> = new Set([".git"]);

/** MAX_SCOPE_PASSES caps how often selectFiles asks core.scope again. */
const MAX_SCOPE_PASSES = 4;

/**
 * selectFiles reads the project out of a folder, listing no more of it than
 * core.scope says the project can reach: starboard.yaml, then every file
 * under scope's walk and each file it names. scope is asked again, until it
 * names nothing new (at most MAX_SCOPE_PASSES times), as the content root
 * and each screen name more files; the content
 * root, the vocabulary files and starboard.yaml are read in full (one that
 * scope says is optional is left out, with a warning, when it cannot be); the
 * other files are given by name (as ""), which lint only checks exist. It
 * returns the files, the content root, and those names (listedOnly).
 */
export async function selectFiles(
  tree: Tree,
  scope: ScopeFn,
): Promise<{ files: Files; content: string; listedOnly: ReadonlySet<string> }> {
  const files: Files = { [CONFIG_FILE]: await tree.read(CONFIG_FILE) };
  const listed = new Set<string>();
  const tried = new Set<string>();
  const view = (): Files => ({ ...Object.fromEntries([...listed].map((p) => [p, ""])), ...files });
  // probe lists each named file the folder holds, saying whether any was new.
  const probe = async (named: string[]): Promise<boolean> => {
    const fresh = [...new Set(named)].filter((p) => !listed.has(p) && !tried.has(p));
    fresh.forEach((p) => tried.add(p));
    const found = await Promise.all(fresh.map((p) => tree.isFile(p)));
    fresh.forEach((p, i) => {
      if (found[i]) listed.add(p);
    });
    return found.includes(true);
  };

  const walked = new Set<string>();
  // walkInto lists each directory not walked yet, saying whether any was.
  const walkInto = async ({ walk, optional = [] }: ScopeResult): Promise<boolean> => {
    const fresh = walk.filter((dir) => !walked.has(dir));
    fresh.forEach((dir) => walked.add(dir));
    for (const paths of await Promise.all(fresh.map((dir) => (optional.includes(dir) ? orWarn(dir, tree.walk(dir)) : tree.walk(dir))))) {
      for (const path of paths ?? []) if (path !== CONFIG_FILE) listed.add(path);
    }
    return fresh.length > 0;
  };

  const first = await scope(files);
  await walkInto(first);
  await probe(first.named);
  await readInto(files, tree, [...listed].filter((p) => inContent(p, first.content)));

  // Each pass can name more files (a design's contract is known only once its
  // airframe.yaml is read, and where the Gantry rulings are once its
  // gantry.yaml is), so ask again until nothing new is named or to
  // read, up to MAX_SCOPE_PASSES.
  const done = new Set<string>();
  let second = await scope(view());
  for (let pass = 1; ; pass++) {
    const [found, went] = [await probe(second.named), await walkInto(second)];
    const fresh = found || went;
    const toRead = second.read.filter((p) => !done.has(p));
    toRead.forEach((p) => done.add(p));
    await readInto(files, tree, toRead, second.optional);
    if ((!fresh && toRead.length === 0) || pass >= MAX_SCOPE_PASSES) break;
    second = await scope(view());
  }
  for (const path of second.present) files[path] = "";
  return { files, content: second.content, listedOnly: new Set(second.present) };
}

async function readInto(files: Files, tree: Tree, paths: string[], optional: readonly string[] = []): Promise<void> {
  const texts = await Promise.all(paths.map((p) => (optional.includes(p) ? orWarn(p, tree.read(p)) : tree.read(p))));
  paths.forEach((p, i) => {
    const text = texts[i];
    if (text !== undefined) files[p] = text;
  });
}

/** orWarn is what reading gives, or undefined, with a warning that says why, when it fails. */
async function orWarn<T>(path: string, reading: Promise<T>): Promise<T | undefined> {
  try {
    return await reading;
  } catch (err) {
    console.warn(`Starboard could not read ${path}, so the Gantry rulings in it are not shown; check its permissions and reload.`, err);
    return undefined;
  }
}

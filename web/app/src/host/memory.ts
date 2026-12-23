// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// An in-memory host: the tests' project, and "Explore the example project",
// which opens examples/travel-app as bundled at build time. Each write
// advances a counter that stands in for the modified time, so the app's
// changed-on-disk check works here as on a real folder; put and remove are
// how a test plays an editor changing a file underneath the app.

import { checkChanges, checkPath, CONFIG_FILE, DEFAULT_CONTENT, NoProjectError } from "./host.ts";
import { OwnFiles } from "../undo-steps.ts";
import type { Files, Host, ScopeFn, Stamp } from "./host.ts";

export interface MemoryOptions {
  name: string;
  /** false makes write collect nothing and change nothing, as a view-only host's would (default true). */
  canWrite?: boolean;
  /** The content root, under whose generated/ and flows/ files may be deleted (default docs/flows). */
  content?: string;
  /** When given, each readAll takes the content root from it (core.scope), as the folder hosts do. */
  scope?: ScopeFn;
}

interface Entry {
  text: string;
  mtime: number;
}

export class MemoryHost implements Host {
  readonly kind = "memory";
  readonly name: string;
  readonly canWrite: boolean;
  private content: string;
  private readonly scope: ScopeFn | undefined;
  private readonly files = new Map<string, Entry>();
  private clock = 0;
  private readonly own = new OwnFiles();

  constructor(files: Files, opts: MemoryOptions) {
    this.name = opts.name;
    this.canWrite = opts.canWrite ?? true;
    this.content = opts.content ?? DEFAULT_CONTENT;
    this.scope = opts.scope;
    for (const [path, text] of Object.entries(files)) this.put(path, text);
  }

  /** readAll is every file; like the folder hosts, it refuses a project without starboard.yaml (NoProjectError). */
  async readAll(): Promise<Files> {
    if (!this.files.has(CONFIG_FILE)) throw new NoProjectError(this.name);
    const out: Files = {};
    for (const [path, entry] of this.files) out[path] = entry.text;
    if (this.scope) this.content = (await this.scope(out)).content;
    return out;
  }

  read(path: string): Promise<string | null> {
    return Promise.resolve(this.files.get(path)?.text ?? null);
  }

  /** stat's size is the text's length, not its bytes: it only tells one text from another, and counting bytes encodes them all. */
  stat(path: string): Promise<Stamp | null> {
    const entry = this.files.get(path);
    return Promise.resolve(entry ? { mtime: entry.mtime, size: entry.text.length } : null);
  }

  async write(changes: Record<string, string | null>): Promise<void> {
    const was = Object.fromEntries(Object.keys(changes).map((path) => [path, this.files.get(path)?.text ?? null]));
    checkChanges(changes, this.content, (path) => this.own.made(path, was[path] ?? null));
    if (!this.canWrite) return;
    this.own.wrote(was, changes);
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) this.remove(path);
      else this.put(path, text);
    }
    // A folder's write lets the page draw and take input before it answers. This one must too:
    // answered at once, all that follows a save of a large project is one long task.
    await new Promise((resolve) => setTimeout(resolve));
  }

  /** put sets a file, as a write or an outside editor would. */
  put(path: string, text: string): void {
    checkPath(path);
    this.files.set(path, { text, mtime: ++this.clock });
  }

  /** remove deletes a file, as an outside editor would. */
  remove(path: string): void {
    this.files.delete(path);
  }
}

/** createMemoryHost holds files in memory. */
export function createMemoryHost(files: Files, opts: MemoryOptions): MemoryHost {
  return new MemoryHost(files, opts);
}

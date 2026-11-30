// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Which changes on disk re-lint a project: kept apart from the editor wiring.

/**
 * Folders whose changes on disk never re-lint: version control, installed
 * packages, and common build output, which a build rewrites by the
 * thousand and no project reads.
 */
export const UNWATCHED_DIRS: ReadonlySet<string> = new Set([
  ".git",
  "node_modules",
  "dist",
  "target",
  "build",
  "out",
  ".next",
  "coverage",
]);

/** unwatched reports whether the project-relative path lies under an UNWATCHED_DIRS folder. */
export function unwatched(path: string): boolean {
  return path.split("/").slice(0, -1).some((part) => UNWATCHED_DIRS.has(part));
}

/**
 * lintsOnChange reports whether a change on disk to the project path rel
 * re-lints: any path outside UNWATCHED_DIRS, and inside them only one of
 * the project's design files (exact path), which a token build rewrites.
 */
export function lintsOnChange(rel: string, design: ReadonlySet<string>): boolean {
  return !unwatched(rel) || design.has(rel);
}

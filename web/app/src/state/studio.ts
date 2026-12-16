// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { signal } from "@preact/signals";

import type { ShellStudio } from "../shell-host.ts";

/** Metadata supplied by the native workspace, absent in the browser and extension. */
export const studioBridge = signal<Pick<ShellStudio, "persistence" | "projectPath"> | null>(null);

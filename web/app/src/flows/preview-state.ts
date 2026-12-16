// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { signal } from "@preact/signals";

/** The open flow editor reports its live diagram error independently of file lint. */
export const flowPreviewIssue = signal<string | null>(null);

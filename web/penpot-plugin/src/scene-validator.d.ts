// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { ImportedSceneDocument } from "./types.js";

/** The build compiles the authoritative scene schema to this static predicate. */
export default function validateScene(value: unknown): value is ImportedSceneDocument;

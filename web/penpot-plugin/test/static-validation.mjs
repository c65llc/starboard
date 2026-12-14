// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSceneInput } from "@c65llc/starboard-penpot-plugin";

assert.ok(parseSceneInput(readFileSync(0, "utf8")).length > 0);

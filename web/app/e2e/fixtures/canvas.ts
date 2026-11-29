// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The example project with two screens added for the canvas specs: one
// whose layout names two regions alike, and one so long that the phone body
// clips its tail away.

import { REGISTRY } from "../helpers.ts";
import type { Files } from "../helpers.ts";
import { travelApp } from "./travel-app.ts";

export const DUPLICATES = "demo.duplicates";
export const OVERFLOW = "demo.overflow";

/** The number of regions in the overflowing screen: far more than a phone body holds. */
export const OVERFLOW_REGIONS = 40;

const header = (title: string) =>
  `    title: ${title}\n    area: demo\n    purpose: A screen for the canvas specs.\n    presentation: root\n`;

/** canvasProject is travelApp() plus the DUPLICATES and OVERFLOW screens. */
export function canvasProject(): Files {
  const files = travelApp();
  const long = Array.from({ length: OVERFLOW_REGIONS }, (_, i) => `      - {region: row-${i + 1}, kind: text, label: Row ${i + 1}}\n`).join("");
  files[REGISTRY] +=
    `  ${DUPLICATES}:\n${header("Duplicates")}    layout:\n` +
    `      - region: group\n        kind: section\n        children:\n` +
    `          - {region: same, kind: text, label: First}\n` +
    `      - {region: same, kind: text, label: Second}\n` +
    `  ${OVERFLOW}:\n${header("Overflow")}    layout:\n${long}`;
  return files;
}

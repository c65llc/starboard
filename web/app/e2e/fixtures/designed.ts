// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Projects with a linked design system, for the wireframe theme specs: the
// canvas project (or the 300-screen one) with the design package's own test
// fixture (internal/design/testdata: axes appearance light|dark and density
// compact|standard|relaxed) in a folder of the project, linked by design.path.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { Files } from "../helpers.ts";
import { canvasProject } from "./canvas.ts";
import { largeProject } from "./large-project.ts";

const ROOT = fileURLToPath(new URL("../../../../internal/design/testdata/", import.meta.url));
const read = (name: string) => readFileSync(`${ROOT}${name}`, "utf8");

/** The folder the design system sits in, and so design.path. */
export const DESIGN = "brand";

/** The contract's path in the project, for a design system in dir. */
export const contractIn = (dir: string = DESIGN) => `${dir}/design-system/generated/json/tokens.json`;

/** withDesign is files with the design system in dir, linked from starboard.yaml. */
export function withDesign(files: Files, dir: string = DESIGN): Files {
  return {
    ...files,
    "starboard.yaml": `${(files["starboard.yaml"] ?? "").replace(/\n*$/, "\n")}design:\n  path: ${dir}\n`,
    [`${dir}/airframe.yaml`]: read("airframe.yaml"),
    [contractIn(dir)]: read("design-system/generated/json/tokens.json"),
  };
}

/** designedProject is the canvas specs' project linked to the design system. */
export const designedProject = (dir: string = DESIGN): Files => withDesign(canvasProject(), dir);

/** designedLarge is the 300-screen project linked to the design system. */
export const designedLarge = (): Files => withDesign(largeProject());

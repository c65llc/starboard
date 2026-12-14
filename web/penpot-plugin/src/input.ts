// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { ImportedSceneDocument } from "./types.js";
export type { ImportedSceneDocument, ImportedSceneRegion } from "./types.js";
import validateScene from "./scene-validator.js";

/** Maximum UTF-8 bytes accepted from a scene file or paste. */
export const MAX_SCENE_INPUT_BYTES = 4 * 1024 * 1024;
/** Maximum number of independently identified scenes in one draw operation. */
export const MAX_SCENES = 512;
const MAX_NESTING = 64;
const MAX_OBJECTS = 100_000;

/** Invalid scene input; the message gives a recovery step and syntax causes remain available. */
export class SceneInputError extends Error {
  override name = "SceneInputError";
}

function checkStructure(value: unknown): void {
  const pending = [{ value, depth: 0 }];
  let objects = 0;
  let current = pending.pop();
  while (current) {
    if (current.depth > MAX_NESTING) throw new SceneInputError("Scene nesting exceeds 64 levels. Export a smaller selection and retry.");
    if (current.value !== null && typeof current.value === "object") {
      if (++objects > MAX_OBJECTS) throw new SceneInputError("Scene object count exceeds 100000. Export a smaller selection and retry.");
      for (const child of Object.values(current.value)) pending.push({ value: child, depth: current.depth + 1 });
    }
    current = pending.pop();
  }
}

/**
 * Parse one public version 1 scene or the CLI's ordered JSON array before host writes.
 * @param text A pasted or file-selected JSON string, bounded to 4 MiB UTF-8.
 * @returns Newly owned scene documents in their authored order, with unique drawing identities.
 * @throws SceneInputError for resource limits, malformed JSON, schema violations or duplicate identities.
 * @example const scenes = parseSceneInput(await file.text());
 */
export function parseSceneInput(text: string): ImportedSceneDocument[] {
  if (typeof text !== "string") throw new SceneInputError("Scene input must be JSON text. Paste scenes exported by Starboard and retry.");
  if (text.length > MAX_SCENE_INPUT_BYTES || new TextEncoder().encode(text).length > MAX_SCENE_INPUT_BYTES) {
    throw new SceneInputError("Scene input exceeds the 4194304 byte limit. Export a smaller selection and retry.");
  }
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch (cause) {
    throw new SceneInputError("Scene input could not be parsed as JSON. Export scenes again or fix the pasted JSON and retry.", { cause });
  }
  checkStructure(value);
  const values: unknown[] = Array.isArray(value) ? value : [value];
  if (values.length === 0 || values.length > MAX_SCENES) {
    throw new SceneInputError("The scene count must be between 1 and 512. Choose a smaller nonempty selection and retry.");
  }
  const scenes: ImportedSceneDocument[] = [];
  const identities = new Set<string>();
  for (const [index, candidate] of values.entries()) {
    if (!validateScene(candidate)) throw new SceneInputError(`Input item ${index + 1} is not a version 1 scene. Export it again with a compatible Starboard version and retry.`);
    const identity = JSON.stringify(candidate.widget ? ["widget", candidate.widget] : ["screen", candidate.screen, candidate.formFactor]);
    if (identities.has(identity)) throw new SceneInputError(`Input item ${index + 1} repeats the same drawing identity. Choose one scene per screen/form factor or widget and retry.`);
    identities.add(identity);
    scenes.push(candidate);
  }
  return scenes;
}

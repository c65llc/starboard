// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import test from "node:test";
import { Buffer } from "node:buffer";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
import { MAX_SCENE_INPUT_BYTES, MAX_SCENES, parseSceneInput, SceneInputError } from "@c65llc/starboard-penpot-plugin";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
function exported(project) {
  return JSON.parse(execFileSync(`${repository}/bin/starboard`, ["--dir", `${repository}/examples/${project}`, "export", "scene"], { encoding: "utf8" }));
}
function rejected(text, pattern) {
  assert.throws(() => parseSceneInput(text), error => error instanceof SceneInputError && pattern.test(error.message));
}

test("consumes every example's actual CLI array without changing scene order or data", () => {
  for (const project of readdirSync(`${repository}/examples`, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
    const scenes = exported(project.name);
    assert.ok(scenes.length > 0, project.name);
    const text = JSON.stringify(scenes);
    assert.deepEqual(parseSceneInput(text), scenes, project.name);
    assert.deepEqual(parseSceneInput(JSON.stringify(scenes[0])), [scenes[0]]);
    assert.equal(JSON.stringify(scenes), text);
  }
});

test("refuses invalid syntax with its original cause and an actionable message", () => {
  assert.throws(() => parseSceneInput("{broken"), error => error instanceof SceneInputError && error.cause instanceof SyntaxError && /Export|Paste/.test(error.message));
  for (const text of [undefined, "", "null", "false", "42", "[]", "[[]]"]) rejected(text, /Paste|Export|Choose/);
});

test("enforces UTF-8 bytes, scene count, nesting and object limits before validation", () => {
  rejected(" ".repeat(MAX_SCENE_INPUT_BYTES + 1), /byte/);
  rejected('"' + "😀".repeat(MAX_SCENE_INPUT_BYTES / 4) + '"', /byte/);
  rejected(JSON.stringify(Array(MAX_SCENES + 1).fill({})), /scene count/);
  rejected("[".repeat(70) + "0" + "]".repeat(70), /nesting/);
  rejected(JSON.stringify({ items: Array.from({ length: 100_001 }, () => ({})) }), /object count/);
});

test("rejects unknown versions, extra members, nonfinite dimensions and malformed nested layout/bindings", () => {
  const scene = exported("travel-app")[0];
  const changed = change => { const value = JSON.parse(JSON.stringify(scene)); change(value); rejected(JSON.stringify(value), /version 1 scene/); };
  changed(value => { value.version = 2; });
  changed(value => { value.unknown = "not part of the contract"; });
  changed(value => { value.widget = "also-a-widget"; });
  changed(value => { value.width = -1; });
  changed(value => { value.root.shown = "yes"; });
  changed(value => { value.regions[0].layout.mode = "invented"; });
  changed(value => { value.bindings.fill = { direct: true, sources: ["one", "two"] }; });
  rejected(JSON.stringify(scene).replace('"width":' + scene.width, '"width":1e999'), /version 1 scene/);
});

test("refuses duplicate screen/form-factor or widget identities while retaining distinct scenes", () => {
  const scene = exported("travel-app")[0];
  rejected(JSON.stringify([scene, scene]), /same drawing identity/);
  const widget = { ...scene, screen: "", widget: "shared-card", formFactor: "" };
  rejected(JSON.stringify([widget, { ...widget, formFactor: "phone" }]), /same drawing identity/);
  const other = { ...scene, formFactor: scene.formFactor + "-different" };
  assert.deepEqual(parseSceneInput(JSON.stringify([scene, other])), [scene, other]);
});

test("accepts exact byte and collection limits without aliasing earlier parses", () => {
  const scene = { ...exported("travel-app")[0], regions: [] };
  const text = JSON.stringify(scene);
  assert.deepEqual(parseSceneInput(text + " ".repeat(MAX_SCENE_INPUT_BYTES - Buffer.byteLength(text))), [scene]);
  const scenes = Array.from({ length: MAX_SCENES }, (_, index) => ({ ...scene, screen: `fixture.${index}`, widget: "" }));
  assert.deepEqual(parseSceneInput(JSON.stringify(scenes)), scenes);
  const first = parseSceneInput(text);
  first[0].title = "consumer changed its own result";
  assert.deepEqual(parseSceneInput(text), [scene]);
});

test("the built public API runs with dynamic string code generation disabled", () => {
  const fixture = fileURLToPath(new URL("./static-validation.mjs", import.meta.url));
  execFileSync(process.execPath, ["--disallow-code-generation-from-strings", fixture], { input: JSON.stringify(exported("travel-app")) });
});

test("retains optional legacy insets without inventing new renderer geometry", () => {
  const scene = exported("travel-app")[0];
  function omitInsets(regions) {
    for (const region of regions) {
      delete region.layout.insets;
      omitInsets(region.children);
      if (region.item) omitInsets([region.item]);
    }
  }
  omitInsets(scene.regions);
  assert.deepEqual(parseSceneInput(JSON.stringify(scene)), [scene]);
});

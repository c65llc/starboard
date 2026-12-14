// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import standaloneCode from "ajv/dist/standalone/index.js";
import { build } from "vite";

const root = new URL("../", import.meta.url);
const generated = new URL("dist/.generated/scene-validator.cjs", root);
mkdirSync(new URL("dist/.generated/", root), { recursive: true });
const schema = JSON.parse(readFileSync(new URL("../../../internal/schema/scene.schema.json", import.meta.url), "utf8"));
// Conditional schema fragments inherit types from the enclosing contract; this
// option changes schema-author lint, never which input values are accepted.
const compiler = new Ajv2020({ strictTypes: false, strictNumbers: true, ownProperties: true, code: { source: true } });
writeFileSync(generated, standaloneCode(compiler, compiler.compile(schema)));
await build({
  configFile: false,
  root: fileURLToPath(root),
  build: {
    emptyOutDir: false,
    minify: false,
    target: "es2022",
    lib: { entry: fileURLToPath(generated), formats: ["es"], fileName: () => "scene-validator.js" },
  },
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Compression prepares test data; its CPU cost is not part of the byte-size contract.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { promisify } from "node:util";
import { brotliCompress } from "node:zlib";

const temporaryDirectory = mkdtempSync(join(tmpdir(), "starboard-wasm-size-"));
let child;
const stop = (signal, code) => {
  if (child) child.kill(signal);
  else {
    rmSync(temporaryDirectory, { recursive: true, force: true });
    process.exit(code);
  }
};
const interrupt = () => stop("SIGINT", 130);
const terminate = () => stop("SIGTERM", 143);
process.on("SIGINT", interrupt);
process.on("SIGTERM", terminate);
try {
  const compressedPath = join(temporaryDirectory, "starboard.wasm.br");
  const bytes = readFileSync(new URL("../dist/starboard.wasm", import.meta.url));
  writeFileSync(compressedPath, await promisify(brotliCompress)(bytes));
  const manifestPath = createRequire(import.meta.url).resolve("vitest/package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const cli = join(dirname(manifestPath), typeof manifest.bin === "string" ? manifest.bin : manifest.bin.vitest);
  child = spawn(process.execPath, [cli, "run", ...process.argv.slice(2)], {
    stdio: "inherit",
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, STARBOARD_TEST_COMPRESSED_WASM: compressedPath },
  });
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", code => resolve(code ?? 1));
  });
} finally {
  process.removeListener("SIGINT", interrupt);
  process.removeListener("SIGTERM", terminate);
  rmSync(temporaryDirectory, { recursive: true, force: true });
}

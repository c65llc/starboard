// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Creates a disposable native profile independent of checkout depth (#154).
 * Logs are copied to artifactsDirectory before cleanup; collection failures
 * retain the profile and report the original cause without masking suite errors.
 * Creation can throw a filesystem error; collect reports its own I/O failures.
 */
export function createTestProfile(artifactsDirectory: string, report: (message: string, cause: unknown) => void = console.error) {
  const userDataDir = mkdtempSync(join(tmpdir(), "sv-"));
  return {
    userDataDir,
    collect: (): void => {
      try {
        const logs = join(userDataDir, "logs");
        if (existsSync(logs)) cpSync(logs, join(artifactsDirectory, "logs"), { recursive: true });
        rmSync(userDataDir, { recursive: true, force: true });
      } catch (cause) {
        report(`Native test log collection or cleanup failed. Inspect ${userDataDir}, save its logs, then remove the profile.`, cause);
      }
    },
  };
}

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { expect, it } from "vitest";
import { commandDialogActions } from "../../src/project-command-dialog.ts";

it("uses fixed capture/base actions and copies selected skill agents", () => {
  expect(commandDialogActions("capture", "", []).run).toEqual({ kind: "capture" });
  expect(commandDialogActions("base", "a".repeat(40), []).preview).toEqual({ kind: "base-update", commit: "a".repeat(40), preview: true });
  const agents = ["codex"];
  const actions = commandDialogActions("skills", "", agents);
  agents.push("cursor");
  expect(actions.preview).toEqual({ kind: "skills", agents: ["codex"], preview: true });
  expect(actions.apply).toEqual({ kind: "skills", agents: ["codex"], preview: false });
});

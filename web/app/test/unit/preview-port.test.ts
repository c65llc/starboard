// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";
import { previewPort } from "../../e2e/preview-port.ts";

describe("isolated preview port", () => {
  it("keeps the existing default and accepts a selected unprivileged port", () => {
    expect(previewPort(undefined)).toBe(4173);
    expect(previewPort("4253")).toBe(4253);
    expect(previewPort("65535")).toBe(65535);
  });

  it.each(["", "0", "1023", "65536", "4.5", "4173; echo unexpected", "not-a-port", "Infinity", " 4253"])("rejects invalid configuration before it can enter a command: %s", value => {
    expect(() => previewPort(value)).toThrow("STARBOARD_E2E_PORT");
  });
});

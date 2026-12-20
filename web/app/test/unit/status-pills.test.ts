// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";
import { presentationWords } from "../../src/components/StatusPills.tsx";

describe("presentationWords", () => {
  it("should say each presentation in plain words", () => {
    expect(presentationWords("root")).toBe("Start screen");
    expect(presentationWords("push")).toBe("Opens on top");
    expect(presentationWords("sheet")).toBe("Opens as a sheet");
  });

  it("should give back a presentation it does not know, or an inherited property name, as written", () => {
    expect(presentationWords("carousel")).toBe("carousel");
    expect(presentationWords("toString")).toBe("toString");
  });
});

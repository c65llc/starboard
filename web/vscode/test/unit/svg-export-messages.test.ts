// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import { checkToExtension, checkValue, MAX_CORE_CHARS } from "@c65llc/starboard-app/src/host/vscode-messages.ts";
import type { RequestType } from "@c65llc/starboard-app/src/host/vscode-messages.ts";

const request = { type: "exportSvg", id: 0, filename: "écran-tablet.svg", svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>é🌲</text></svg>' };

const requestType: RequestType = "exportSvg";

describe("SVG save message guards", () => {
  it("accepts a bounded Unicode SVG basename and exact renderer text", () => {
    expect(checkToExtension(request)).toEqual({ ok: true, value: request });
  });

  it("refuses paths, URLs, control characters and non-SVG basenames", () => {
    for (const filename of ["../export.svg", "/export.svg", "dir/export.svg", "dir\\export.svg", "file:export.svg", ".hidden.svg", "export.svg\n", "export\0.svg", "export.html", "-bad/name.svg"]) {
      expect(checkToExtension({ ...request, filename }), filename).toMatchObject({ ok: false });
    }
  });

  it("refuses missing, oversized and non-string filename hints", () => {
    for (const filename of [undefined, null, 1, {}, [], "", "a".repeat(252) + ".svg"]) {
      expect(checkToExtension({ ...request, filename })).toMatchObject({ ok: false });
    }
  });

  it("refuses destination URI, path and other unknown request fields", () => {
    for (const extra of [{ uri: "file:///project/starboard.yaml" }, { path: "starboard.yaml" }, { destination: "export.svg" }, { extra: true }]) {
      expect(checkToExtension({ ...request, ...extra })).toMatchObject({ ok: false });
    }
  });

  it("refuses fields inherited from a prototype instead of owned by the message", () => {
    const inherited = Object.assign(Object.create({ filename: request.filename }) as object, {
      type: request.type, id: request.id, svg: request.svg, uri: "file:///other.svg",
    });
    expect(checkToExtension(inherited)).toMatchObject({ ok: false });
  });

  it("requires a nonnegative safe integer request ID", () => {
    for (const id of [undefined, null, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, Infinity, "1"]) {
      expect(checkToExtension({ ...request, id })).toMatchObject({ ok: false });
    }
  });

  it("refuses empty, missing and non-text SVG payloads", () => {
    for (const svg of ["", undefined, null, 1, {}, []]) {
      expect(checkToExtension({ ...request, svg })).toMatchObject({ ok: false });
    }
  });

  it("enforces the existing character limit without truncating allowed text", () => {
    const svg = "x".repeat(MAX_CORE_CHARS);
    const packet = { ...request, svg };
    const checked = checkToExtension(packet);
    expect(checked.ok).toBe(true);
    if (checked.ok) expect(checked.value === packet).toBe(true);
    expect(checkToExtension({ ...request, svg: svg + "x" })).toMatchObject({ ok: false });
  });

  it("accepts only true for saved or false for cancelled", () => {
    expect(checkValue(requestType, true)).toEqual({ ok: true, value: true });
    expect(checkValue(requestType, false)).toEqual({ ok: true, value: false });
    for (const value of [undefined, null, 0, 1, "saved", "cancelled", {}, []]) {
      expect(checkValue(requestType, value)).toMatchObject({ ok: false });
    }
  });
});

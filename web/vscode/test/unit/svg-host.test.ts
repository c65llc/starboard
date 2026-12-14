// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import { describe, expect, it } from "vitest";

import type { Host } from "@c65llc/starboard-app/src/host/host.ts";
import { Channel, VscodeHost } from "@c65llc/starboard-app/src/host/vscode.ts";
import type { ToExtension } from "@c65llc/starboard-app/src/host/vscode-messages.ts";

const filename = "écran-phone.svg";
const svg = '<svg xmlns="http://www.w3.org/2000/svg">é🌲</svg>\n';

function fixture() {
  const sent: ToExtension[] = [];
  let receive: (data: unknown) => void = () => undefined;
  const channel = new Channel({ post: msg => sent.push(msg), listen: handle => { receive = handle; }, warn: () => undefined });
  const host: Host = new VscodeHost(channel, "fixture");
  return { host, sent, reply: (value: unknown) => receive(value) };
}

describe("VscodeHost SVG save capability", () => {
  it("sends exact renderer text and returns saved or cancelled", async () => {
    for (const saved of [true, false]) {
      const f = fixture();
      const pending = f.host.exportSvg?.(filename, svg);
      expect(f.sent).toEqual([{ type: "exportSvg", id: 1, filename, svg }]);
      f.reply({ type: "reply", id: 1, ok: true, value: saved });
      expect(await pending).toBe(saved);
    }
  });

  it("refuses unsafe input before posting to the extension", async () => {
    const f = fixture();
    await expect(Promise.resolve(f.host.exportSvg?.("../unsafe.svg", svg))).rejects.toMatchObject({ name: "PanelError", message: expect.stringMatching(/SVG.*retry/i) });
    expect(f.sent).toHaveLength(0);
  });

  it("rejects a malformed save reply rather than reporting success", async () => {
    const f = fixture();
    const pending = f.host.exportSvg?.(filename, svg);
    f.reply({ type: "reply", id: 1, ok: true, value: "saved" });
    await expect(Promise.resolve(pending)).rejects.toThrow(/saved or cancelled/);
  });

  it("keeps the extension's failure name, original detail and recovery step", async () => {
    const f = fixture();
    const pending = f.host.exportSvg?.(filename, svg);
    f.reply({ type: "reply", id: 1, ok: false, name: "SvgSaveError", error: "Could not export: destination permission denied. Choose another SVG and retry." });
    await expect(Promise.resolve(pending)).rejects.toMatchObject({ name: "SvgSaveError", message: expect.stringMatching(/destination permission denied.*retry/i) });
  });
});

// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC
// @vitest-environment jsdom

import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({link: vi.fn(), command: vi.fn()}));
vi.mock("../../src/screens/history.ts", () => ({projectCommand: calls.command}));
vi.mock("../../src/store.ts", async () => {
  const {signal} = await import("@preact/signals");
  return {app: {reads: signal(0), applyLinkWidget: calls.link}};
});
import { LinkWidgetTokens } from "../../src/components/LinkWidgetTokens.tsx";
import { app } from "../../src/store.ts";

function deferred() {
  let resolve!: (outcome: string) => void;
  const promise = new Promise<string>(done => {resolve = done;});
  return {promise, resolve};
}
const button = () => document.querySelector("button") as HTMLButtonElement;
beforeEach(() => {
  vi.clearAllMocks();
  calls.command.mockImplementation((start: (change: () => void) => Promise<string>) => start(() => undefined));
});
afterEach(() => render(null, document.body));

it("prevents duplicate links and restores the action after completion", async () => {
  const result = deferred();
  calls.link.mockReturnValue(result.promise);
  await act(() => render(h(LinkWidgetTokens, {widget: "price-card"}), document.body));
  await act(() => {button().click(); button().click();});
  expect(calls.link).toHaveBeenCalledTimes(1);
  expect(calls.link).toHaveBeenCalledWith("price-card", expect.any(Function));
  expect(button().disabled).toBe(true);
  expect(button().textContent).toBe("Linking…");
  await act(async () => {result.resolve("saved"); await result.promise;});
  expect(button().disabled).toBe(false);
  expect(button().textContent).toBe("Link to Tokens");
});

it("does not let an old completion unlock a newer project's in-flight action", async () => {
  const old = deferred();
  const newer = deferred();
  calls.link.mockReturnValueOnce(old.promise).mockReturnValueOnce(newer.promise);
  await act(() => render(h(LinkWidgetTokens, {widget: "price-card"}), document.body));
  await act(() => button().click());
  await act(() => {app.reads.value++;});
  expect(button().disabled).toBe(false);
  await act(() => button().click());
  await act(async () => {old.resolve("discarded"); await old.promise;});
  expect(button().disabled).toBe(true);
  await act(async () => {newer.resolve("saved"); await newer.promise;});
  expect(button().disabled).toBe(false);
});

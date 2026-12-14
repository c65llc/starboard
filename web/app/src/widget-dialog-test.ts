// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Dynamically imported only by the STARBOARD_PANEL_TEST branch in embed.tsx.
// Exercise real controls, never call an edit or write API from this probe.

const paint = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
function button(root: ParentNode, name: string): HTMLButtonElement {
  const found = [...root.querySelectorAll("button")].find(node => node.textContent?.trim() === name);
  if (!found) throw new Error(`Widget dialog has no ${name} button`);
  return found;
}
function finished(dialog: HTMLDialogElement, preview: boolean): boolean {
  return !dialog.isConnected || !dialog.open || !!dialog.querySelector('[role="alert"]') || (preview && !!dialog.querySelector("img"));
}
function settle(dialog: HTMLDialogElement, preview: boolean, click: () => void): Promise<void> {
  return new Promise(resolve => {
    const observer = new MutationObserver(() => {
      if (finished(dialog, preview)) { observer.disconnect(); resolve(); }
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    click();
    if (finished(dialog, preview)) { observer.disconnect(); resolve(); }
  });
}
/**
 * exerciseWidgetDialog drives fixed controls in a native integration-test page.
 * @param action A fixed dialog action, never arbitrary script or a selector.
 * @param fields Named draft fields accepted by the bounded test protocol.
 * @returns The visible dialog and route state as JSON for native assertions.
 * @throws If an expected control is absent; the owning harness bounds completion.
 */
export async function exerciseWidgetDialog(
  action: "open" | "preview" | "create" | "cancel" | "remove-open" | "remove" | "remove-cancel",
  fields: { id: string; title: string; purpose: string },
): Promise<string> {
  if (action === "remove-open" || action === "remove" || action === "remove-cancel") return exerciseRemovalDialog(action, fields.id);
  if (action === "open") {
    button(document, "New widget").click();
    await paint();
  }
  const dialog = document.querySelector<HTMLDialogElement>('dialog[aria-labelledby="new-widget-title"]');
  if (!dialog?.open) throw new Error("The New widget dialog is not open");
  if (action === "open") {
    for (const [key, value] of Object.entries(fields)) {
      const label = [...dialog.querySelectorAll("label")].find(node => node.querySelector("span")?.textContent?.toLowerCase() === key);
      const input = label?.querySelector("input");
      if (!input) throw new Error(`Widget dialog has no ${key} field`);
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  } else if (action === "cancel") button(dialog, "Cancel").click();
  else await settle(dialog, action === "preview", () => button(dialog, action === "preview" ? "Preview" : "Create widget").click());
  await paint();
  return JSON.stringify({ open: dialog.isConnected && dialog.open,
    preview: dialog.querySelector("img")?.getAttribute("src") ?? "",
    problem: dialog.querySelector('[role="alert"]')?.textContent ?? "", route: location.hash });
}


async function exerciseRemovalDialog(action: "remove-open" | "remove" | "remove-cancel", id: string): Promise<string> {
  if (location.hash !== `#/widgets/${encodeURIComponent(id)}`) throw new Error("Open the named definition before exercising its removal dialog");
  if (action === "remove-open") {
    button(document, "Remove definition").click();
    await paint();
  }
  const dialog = document.querySelector<HTMLDialogElement>('dialog[aria-labelledby="remove-widget-title"]');
  if (!dialog?.open || dialog.querySelector("#remove-widget-title")?.textContent !== `Remove ${id}?`) throw new Error("The named removal dialog is not open");
  if (action === "remove-cancel") button(dialog, "Cancel").click();
  else if (action === "remove") await settle(dialog, false, () => button(dialog, "Remove definition").click());
  await paint();
  return JSON.stringify({ open: dialog.isConnected && dialog.open, preview: "",
    problem: dialog.querySelector('[role="alert"]')?.textContent ?? "", route: location.hash });
}

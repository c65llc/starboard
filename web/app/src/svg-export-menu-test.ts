// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Imported only by integration-test embeds. Drive controls, never export APIs.
/** Click the fixed File export command and return its visible completion notice. */
export async function exerciseSvgExportMenu(): Promise<string> {
  const file = [...document.querySelectorAll("button")].find(button => button.textContent?.trim() === "File");
  if (!file) throw new Error("The editor panel has no File menu");
  file.click();
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  const item = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(button => button.textContent?.trim() === "Export Wireframe SVG…");
  if (!item || item.disabled) throw new Error("The editor panel has no enabled SVG export item");
  const before = document.querySelector(".toasts")?.textContent ?? "";
  return new Promise(resolve => {
    const observer = new MutationObserver(() => {
      const notice = document.querySelector(".toast__text")?.textContent ?? "";
      if (notice && (document.querySelector(".toasts")?.textContent ?? "") !== before) {
        observer.disconnect();
        resolve(notice);
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    item.click();
  });
}

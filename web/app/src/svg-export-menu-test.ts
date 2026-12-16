// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// Imported only by integration-test embeds. Drive controls, never export APIs.
function changed<T>(read: () => T | null, description: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const observer = new MutationObserver(check);
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(new Error("The SVG menu probe did not observe " + description + ". Check the panel DOM and retry the integration test."));
    }, 10_000);
    function check() {
      const value = read();
      if (value !== null) { observer.disconnect(); clearTimeout(timer); resolve(value); }
    }
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    check();
  });
}

/** Click the fixed File export command and return its fresh visible completion notice. */
export async function exerciseSvgExportMenu(): Promise<string> {
  const file = [...document.querySelectorAll("button")].find(button => button.textContent?.trim() === "File");
  if (!file) throw new Error("The editor panel has no File menu");
  // An occluded native webview may stop painting while its DOM keeps updating.
  file.click();
  const item = await changed(() => [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(button => button.textContent?.trim() === "Export Wireframe SVG…" && !button.disabled) ?? null, "the enabled export item");
  const dismiss = [...document.querySelectorAll<HTMLButtonElement>(".toast button")].find(button => button.textContent?.trim() === "Dismiss");
  if (dismiss) {
    const old = dismiss.closest(".toast");
    const text = old?.textContent;
    dismiss.click();
    await changed(() => !old?.isConnected || old.textContent !== text ? true : null, "the previous notice being dismissed");
  }
  const before = document.querySelector(".toasts")?.textContent ?? "";
  const completed = changed(() => {
    const notice = document.querySelector(".toast__text")?.textContent ?? "";
    return notice && (document.querySelector(".toasts")?.textContent ?? "") !== before ? notice : null;
  }, "a fresh export result");
  item.click();
  return completed;
}

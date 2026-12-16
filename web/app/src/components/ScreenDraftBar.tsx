// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

import type { Files } from "@c65llc/starboard-core";

import { diff } from "../flows/body.ts";
import { applicableDraft, discardScreenDraft, saveScreenDraft, screenDraft } from "../screens/studio-draft.ts";

export function ScreenDraftBar({ files, preview, setPreview }: { files: Files; preview: boolean; setPreview(open: boolean): void }) {
  const draft = screenDraft.value;
  const ready = applicableDraft(draft, files);
  if (!draft) return null;
  const canSave = draft.phase === "ready" && ready !== null;
  const sourceChanged = draft.preview && !ready && draft.phase !== "saving";
  const status = sourceChanged ? "The source changed. Discard this draft to edit the latest file."
    : draft.phase === "checking" ? "Checking change…" : draft.phase === "saving" ? "Saving…" : draft.message;
  return (
    <footer class="studio-commit">
      <span role="status">{draft.ops.length === 1 ? "1 pending change" : draft.ops.length + " pending changes"}{status ? " · " + status : ""}</span>
      <div class="studio-commit__actions">
        <button class="button" type="button" disabled={!ready || draft.phase === "saving"} aria-expanded={preview} onClick={() => setPreview(!preview)}>Preview Diff</button>
        <button class="button button--primary" type="button" disabled={!canSave} aria-keyshortcuts="Meta+S" onClick={() => void saveScreenDraft()}>Save Changes</button>
        <button class="button button--plain" type="button" disabled={draft.phase === "saving"} onClick={() => { discardScreenDraft(); setPreview(false); }}>Discard Draft</button>
      </div>
      {preview && ready ? (
        <section class="studio-commit__diff" aria-label="Source diff">
          {Object.entries(ready.writes).map(([path, after]) => {
            const before = draft.original[path] ?? "";
            const change = diff(before, after);
            const first = change.from === 0 ? 0 : before.lastIndexOf("\n", change.from - 1) + 1;
            const last = before.indexOf("\n", change.to);
            const end = last === -1 ? before.length : last;
            return (
              <div key={path}>
                <p><code>{path}</code></p>
                <pre><del>{before.slice(first, end)}</del></pre>
                <pre><ins>{before.slice(first, change.from) + change.insert + before.slice(change.to, end)}</ins></pre>
              </div>
            );
          })}
        </section>
      ) : null}
    </footer>
  );
}

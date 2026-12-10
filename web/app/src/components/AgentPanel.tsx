// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// The agent chat panel: a drawer beside the view where the user talks to
// the model they chose, which reads and edits the project through
// Starboard's own tools. Its changes wait in a card, with a diff per file,
// until the user applies or discards them. Everything the model or the
// project says is shown as text, never as HTML.

import { useEffect, useRef, useState } from "preact/hooks";

import { agent, agentKeyReady, agentKeys, agentOpen, agentSettings, refreshKeyReady } from "../agent/store.ts";
import { diffLines } from "../agent/linediff.ts";
import { checkBaseUrl } from "../agent/transport.ts";
import { DEFAULT_BASE_URLS, DEFAULT_MODELS } from "../agent/providers.ts";
import type { ProviderKind } from "../agent/providers.ts";
import type { Entry, Pending } from "../agent/session.ts";

import "../views/agent.css";

const PROVIDER_LABELS: Record<ProviderKind, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI or compatible",
};

function Settings({ onDone }: { onDone: () => void }) {
  const current = agentSettings.settings.value;
  const [kind, setKind] = useState<ProviderKind>(current.kind);
  const [baseUrl, setBaseUrl] = useState(current.baseUrl);
  const [model, setModel] = useState(current.model);
  const external = agentKeys.value.external;
  // The page holds no key on the desktop, so there is none to show.
  const [key, setKey] = useState(external ? "" : agentSettings.key.value);
  const [remember, setRemember] = useState(agentSettings.rememberKey.value);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Whether the keychain already holds a key for the address being typed.
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!external) return;
    let live = true;
    let url: string;
    try {
      url = checkBaseUrl(baseUrl);
    } catch {
      setSaved(false);
      return;
    }
    agentKeys.value.hasKey(url).then(
      (has) => live && setSaved(has),
      () => live && setSaved(false),
    );
    return () => {
      live = false;
    };
  }, [external, baseUrl]);

  const changeKind = (next: ProviderKind) => {
    // Switching provider moves the defaults along, unless the user changed them.
    if (baseUrl === DEFAULT_BASE_URLS[kind]) setBaseUrl(DEFAULT_BASE_URLS[next]);
    if (model === DEFAULT_MODELS[kind]) setModel(DEFAULT_MODELS[next]);
    setKind(next);
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const url = checkBaseUrl(baseUrl);
      if (!model.trim()) throw new Error("Name a model, such as the one your provider's docs list for chat with tools.");
      if (!key.trim() && !(external && saved)) throw new Error("Paste an API key from your provider.");
      if (key.trim()) await agentKeys.value.saveKey(url, key.trim(), remember);
      agentSettings.save({ kind, baseUrl: url, model: model.trim() });
      agent.reset();
      await refreshKeyReady();
      onDone();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form class="agent-settings" onSubmit={(e) => void submit(e)} aria-labelledby="agent-settings-title">
      <h3 id="agent-settings-title" class="agent-settings__title">
        Agent settings
      </h3>
      <label class="agent-field">
        <span>Provider</span>
        <select value={kind} onChange={(e) => changeKind(e.currentTarget.value as ProviderKind)}>
          {(Object.keys(PROVIDER_LABELS) as ProviderKind[]).map((k) => (
            <option key={k} value={k}>
              {PROVIDER_LABELS[k]}
            </option>
          ))}
        </select>
      </label>
      <label class="agent-field">
        <span>API address</span>
        <input type="url" value={baseUrl} spellcheck={false} autocomplete="off" onInput={(e) => setBaseUrl(e.currentTarget.value)} />
      </label>
      <label class="agent-field">
        <span>Model</span>
        <input type="text" value={model} spellcheck={false} autocomplete="off" onInput={(e) => setModel(e.currentTarget.value)} />
      </label>
      <label class="agent-field">
        <span>API key</span>
        <input
          type="password"
          value={key}
          autocomplete="off"
          placeholder={external && saved ? "Saved in the keychain; paste a new one to replace it" : ""}
          onInput={(e) => setKey(e.currentTarget.value)}
        />
      </label>
      {external ? null : (
        <label class="agent-check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.currentTarget.checked)} />
          <span>Remember the key in this browser</span>
        </label>
      )}
      <p class="agent-hint">
        {external
          ? "The key is kept in your system's keychain, and only the app itself reads it, not this window."
          : remember
            ? "The key is stored in this browser's local storage, where other code on this site could read it. Leave this off on a shared computer."
            : "The key is kept only while this tab is open."}{" "}
        It is sent only to the API address above. The project's files go to that provider as the agent reads them.
      </p>
      {problem ? (
        <p class="agent-problem" role="alert">
          {problem}
        </p>
      ) : null}
      <div class="agent-settings__actions">
        <button type="submit" class="button button--small button--primary" disabled={saving}>
          Save
        </button>
        {agentKeyReady.value ? (
          <button type="button" class="button button--small" onClick={onDone}>
            Cancel
          </button>
        ) : null}
      </div>
    </form>
  );
}

function EntryView({ entry }: { entry: Entry }) {
  switch (entry.kind) {
    case "user":
      return <li class="agent-msg agent-msg--user">{entry.text}</li>;
    case "assistant":
      return <li class="agent-msg agent-msg--assistant">{entry.text}</li>;
    case "tool":
      return (
        <li class={`agent-tool${entry.isError ? " agent-tool--error" : ""}`}>
          <span class="agent-tool__name">{entry.title}</span>
          {entry.isError ? " failed" : entry.changed.length > 0 ? ` · proposed changes to ${entry.changed.join(", ")}` : ""}
        </li>
      );
    case "note":
      return <li class={`agent-note agent-note--${entry.tone}`}>{entry.text}</li>;
  }
}

function FileDiff({ path, before, after }: { path: string; before: string | null; after: string | null }) {
  const lines = diffLines(before, after);
  const what = before === null ? "new" : after === null ? "deleted" : "changed";
  return (
    <details class="agent-diff">
      <summary>
        <code>{path}</code> <span class="agent-diff__what">{what}</span>
      </summary>
      <pre class="agent-diff__body" tabIndex={0} aria-label={`Changes to ${path}`}>
        {lines.map((l, i) => (
          <span key={i} class={`agent-diff__line agent-diff__line--${l.kind}`}>
            {l.kind === "add" ? "+ " : l.kind === "del" ? "- " : l.kind === "fold" ? "⋯ " : "  "}
            {l.text}
            {"\n"}
          </span>
        ))}
      </pre>
    </details>
  );
}

function PendingCard({ pending, busy }: { pending: Pending; busy: boolean }) {
  const paths = Object.keys(pending.after).sort();
  return (
    <section class="agent-pending" aria-labelledby="agent-pending-title">
      <h3 id="agent-pending-title" class="agent-pending__title">
        Proposed changes ({paths.length} {paths.length === 1 ? "file" : "files"})
      </h3>
      {paths.map((p) => (
        <FileDiff key={p} path={p} before={pending.before[p] ?? null} after={pending.after[p] ?? null} />
      ))}
      <div class="agent-pending__actions">
        <button type="button" class="button button--small button--primary" disabled={busy} onClick={() => void agent.applyPending()}>
          Apply
        </button>
        <button type="button" class="button button--small" disabled={busy} onClick={agent.discardPending}>
          Discard
        </button>
      </div>
    </section>
  );
}

export function AgentPanel() {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const entries = agent.entries.value;
  const busy = agent.busy.value;
  const pending = agent.pending.value;
  const applied = agent.applied.value;
  const settings = agentSettings.settings.value;
  const configured = agentKeyReady.value === true;
  useEffect(() => {
    if (agentOpen.value && agentKeyReady.value === null) void refreshKeyReady();
  }, [agentOpen.value]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [entries.length, pending]);
  useEffect(() => {
    if (agentOpen.value && configured && !editing) input.current?.focus();
  }, [configured, editing]);

  if (!agentOpen.value) return null;

  const send = () => {
    if (!draft.trim() || busy) return;
    void agent.send(draft);
    setDraft("");
  };

  return (
    <aside
      class="agent-panel"
      aria-labelledby="agent-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") agentOpen.value = false;
      }}
    >
      <header class="agent-panel__header">
        <h2 id="agent-title" class="agent-panel__title">
          Agent
        </h2>
        <span class="agent-panel__model">{configured ? `${PROVIDER_LABELS[settings.kind]} · ${settings.model}` : "Not set up"}</span>
        <div class="agent-panel__actions">
          {configured ? (
            <button type="button" class="button button--small" onClick={() => setEditing(!editing)} aria-expanded={editing}>
              Settings
            </button>
          ) : null}
          <button type="button" class="button button--small" onClick={agent.reset} disabled={entries.length === 0 && !pending}>
            New chat
          </button>
          <button type="button" class="button button--small" aria-label="Close the agent panel" onClick={() => (agentOpen.value = false)}>
            Close
          </button>
        </div>
      </header>
      {!configured || editing ? (
        <Settings onDone={() => setEditing(false)} />
      ) : (
        <>
          <div class="agent-log" ref={log} role="log" aria-live="polite" aria-label="Chat" tabIndex={0}>
            <ol class="agent-log__list">
              {entries.length === 0 ? (
                <li class="agent-note agent-note--info">
                  Ask the agent to add or change screens, regions and flows. It proposes changes; nothing is saved until you apply them.
                </li>
              ) : null}
              {entries.map((e, i) => (
                <EntryView key={i} entry={e} />
              ))}
              {busy ? <li class="agent-note agent-note--info">Working…</li> : null}
            </ol>
          </div>
          {pending ? <PendingCard pending={pending} busy={busy} /> : null}
          {applied && !pending ? (
            <div class="agent-applied">
              <span>Changes applied.</span>
              <button type="button" class="button button--small" disabled={busy} onClick={() => void agent.undoApplied()}>
                Undo
              </button>
            </div>
          ) : null}
          <form
            class="agent-compose"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <label class="visually-hidden" for="agent-input">
              Message the agent
            </label>
            <textarea
              id="agent-input"
              ref={input}
              rows={3}
              value={draft}
              placeholder="Add a settings screen with a sign-out button…"
              onInput={(e) => setDraft(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
            />
            {busy ? (
              <button type="button" class="button button--small" onClick={agent.stop}>
                Stop
              </button>
            ) : (
              <button type="submit" class="button button--small button--primary" disabled={!draft.trim()}>
                Send
              </button>
            )}
          </form>
        </>
      )}
    </aside>
  );
}

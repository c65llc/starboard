// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// A screen's ID, and the screen itself: renaming it, which its links and
// flows follow, and removing it, after saying what still names it. Both are
// one step to undo.

import { useRef, useState } from "preact/hooks";
import type { Model, Screen } from "@c65llc/starboard-core";

import { navigate } from "../router.ts";
import { sayOn, saveStatus, words } from "../screens/editor.ts";
import { edit } from "../screens/history.ts";
import { newScreenProblem } from "../screens/logic.ts";
import { brokenBy, rulingsLeft, usesOf } from "../screens/screen-uses.ts";
import { Fold, TextField } from "./Fields.tsx";

export function ScreenIdentity({ screen, model }: { screen: Screen; model: Model }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const { id } = screen;
  const uses = usesOf(model, id);
  const broken = brokenBy(uses);

  const some = (n: number, one: string) => (n === 0 ? [] : [`${n} ${one}${n === 1 ? "" : "s"}`]);
  const followers = [...some(uses.screens.length + uses.widgets.length, "link"), ...some(uses.flows.length, "flow")];

  const rename = async (to: string) => {
    const outcome = await edit([{ op: "renameScreen", screen: id, to }], { before: { screen: id }, after: { screen: to } });
    if (outcome !== "saved" && outcome !== "pending") return;
    sayOn(to, [`Renamed to ${to}.`, rulingsLeft(uses.rulings, id)].filter(Boolean).join(" "));
    navigate({ name: "screens", screen: to });
  };
  const remove = async () => {
    if (isSaving) return;
    setSaving(true);
    setProblem(null);
    const outcome = await edit([{ op: "removeScreen", screen: id }], {
      before: { screen: id },
      after: {},
      beforeRoute: { name: "screens", screen: id },
      afterRoute: { name: "screens" },
    });
    setSaving(false);
    if (outcome !== "saved" && outcome !== "pending") {
      setProblem(saveStatus.peek() ?? words(outcome));
      return;
    }
    dialog.current?.close();
    navigate({ name: "screens" });
  };
  return (
    <Fold label="Rename or remove">
      <TextField
        label="ID"
        value={id}
        required
        hint="Links and flows follow a new ID."
        check={(v) => newScreenProblem({ id: v, title: screen.title || v }, model.screens, model.idPattern) ?? undefined}
        confirm={(v) => ({ label: `Rename to ${v}`, note: followers.length > 0 ? `${followers.join(" and ")} will follow.` : "Nothing else names it." })}
        commit={(v) => void rename(v)}
      />
      <button
        type="button"
        class="button button--small"
        ref={opener}
        onClick={() => {
          setProblem(null);
          dialog.current?.showModal();
        }}
      >
        Remove screen…
      </button>
      <dialog class="dialog" ref={dialog} aria-labelledby="remove-screen-title" onClose={() => opener.current?.focus()}>
        <div class="dialog__form">
          <h2 class="dialog__title" id="remove-screen-title">
            Remove {screen.title || id}?
          </h2>
          <p>{broken ? `Links from ${broken} will point at nothing. Problems will list them.` : "Nothing in this project links to it."}</p>
          {uses.rulings > 0 ? <p>{rulingsLeft(uses.rulings, id)}</p> : null}
          <p>You can undo this.</p>
          {problem ? (
            <p class="dialog__problem" role="alert">
              {problem}
            </p>
          ) : null}
          <div class="dialog__actions">
            <button type="button" class="button button--small" disabled={isSaving} onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button type="button" class="button button--primary button--small" disabled={isSaving} onClick={() => void remove()}>
              {isSaving ? "Removing…" : "Remove screen"}
            </button>
          </div>
        </div>
      </dialog>
    </Fold>
  );
}

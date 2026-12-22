// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026 C65 LLC

// New screen: a button and a modal <dialog> (the browser keeps focus
// inside it and closes it on Escape; focus goes back where it was). In the
// screen editor there is no button: the screen picker and the project menu
// ask for the dialog through newScreenOpen. The
// ID is checked against core's own form (model.idPattern) before the
// addScreen edit runs; once saved, the editor opens the new screen.

import { useEffect, useRef, useState } from "preact/hooks";
import type { Model } from "@c65llc/starboard-core";

import { navigate } from "../router.ts";
import { newScreenOpen, selectRegion, words } from "../screens/editor.ts";
import { edit } from "../screens/history.ts";
import { screenIdFrom } from "../screens/naming.ts";
import { newScreenProblem } from "../screens/logic.ts";

interface Props {
  model: Model;
  /** Show the New screen button; without it, the dialog opens when newScreenOpen is set. */
  button?: boolean;
}

export function NewScreen({ model, button = true }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  // Where focus was when the dialog opened: it goes back there.
  const from = useRef<HTMLElement | null>(null);
  const idField = useRef<HTMLInputElement>(null);
  const titleField = useRef<HTMLInputElement>(null);
  // The ID follows the name until it is typed over; emptied, it follows again.
  const [typedId, setId] = useState("");
  const [title, setTitle] = useState("");
  const [area, setArea] = useState("");
  const [presentation, setPresentation] = useState("push");
  const id = typedId || screenIdFrom(area, title);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const show = () => {
    from.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    setId("");
    setTitle("");
    setArea(model.areas[0] ?? "");
    setPresentation(model.presentations.includes("push") ? "push" : (model.presentations[0] ?? ""));
    setProblem(null);
    dialog.current?.showModal();
    titleField.current?.focus();
  };
  const close = () => dialog.current?.close();
  const asked = newScreenOpen.value;
  useEffect(() => {
    if (button || !asked) return;
    newScreenOpen.value = false;
    if (!dialog.current?.open) show();
  }, [asked, button]);

  const submit = async (e: Event) => {
    e.preventDefault();
    const wrong = newScreenProblem({ id, title }, model.screens, model.idPattern);
    if (wrong) {
      setProblem(wrong);
      (title.trim() === "" ? titleField : idField).current?.focus();
      return;
    }
    const screen = id.trim();
    setBusy(true);
    const outcome = await edit([
      { op: "addScreen", value: { id: screen, title: title.trim(), area: area.trim(), presentation, status: "proposed" } },
    ]);
    setBusy(false);
    if (outcome !== "saved" && outcome !== "pending") {
      setProblem(words(outcome));
      return;
    }
    close();
    selectRegion(screen);
    navigate({ name: "screens", screen });
  };

  return (
    <>
      {button ? (
        <button type="button" class="button button--plain button--small new-screen" ref={opener} onClick={show}>
          New screen
        </button>
      ) : null}
      <dialog
        class="dialog"
        ref={dialog}
        aria-labelledby="new-screen-title"
        onClose={() => {
          const back = from.current?.isConnected ? from.current : opener.current;
          back?.focus();
        }}
      >
        <form class="dialog__form" onSubmit={(e) => void submit(e)} noValidate>
          <h2 id="new-screen-title" class="dialog__title">
            New screen
          </h2>
          <label class="field">
            <span>Title</span>
            <input ref={titleField} type="text" value={title} autocomplete="off" onInput={(e) => setTitle(e.currentTarget.value)} />
          </label>
          {model.areas.length > 0 ? (
            <label class="field">
              <span>Area</span>
              <select value={area} onChange={(e) => setArea(e.currentTarget.value)}>
                {model.areas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label class="field">
              <span>Area</span>
              <input type="text" value={area} onInput={(e) => setArea(e.currentTarget.value)} />
            </label>
          )}
          <label class="field">
            <span id="new-screen-id-label">ID</span>
            <input
              ref={idField}
              type="text"
              value={id}
              autocomplete="off"
              spellcheck={false}
              placeholder="area.name"
              aria-labelledby="new-screen-id-label"
              aria-describedby="new-screen-id-hint"
              aria-invalid={problem ? "true" : undefined}
              onInput={(e) => setId(e.currentTarget.value)}
            />
            <small class="field__hint" id="new-screen-id-hint">
              Follows the title and area. Flows and links name the screen by it.
            </small>
          </label>
          <label class="field">
            <span>Presentation</span>
            <select value={presentation} onChange={(e) => setPresentation(e.currentTarget.value)}>
              {model.presentations.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <p class="field__hint">It starts as proposed: still to be built. Mark it shipped once it is.</p>
          {problem ? (
            <p class="dialog__problem" role="alert">
              {problem}
            </p>
          ) : null}
          <div class="dialog__actions">
            <button type="button" class="button button--small" onClick={close}>
              Cancel
            </button>
            <button type="submit" class="button button--primary button--small" disabled={busy}>
              Add screen
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
